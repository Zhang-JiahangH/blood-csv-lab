const $ = id => document.getElementById(id);
const dictionary = {
  private:['No uploads','本地处理，不上传'],
  subtitle:['Paste a spreadsheet or drop a file. Keep IDs, dates and leading zeros as text.','粘贴表格或拖入文件。所有值都保留为字符串，编号的前导零也会保留。'],
  example:['Load example','载入示例'],open:['Open file','打开文件'],clear:['Clear','清空'],
  sep:['Delimiter','分隔符'],auto:['Auto','自动'],comma:['Comma','逗号'],tab:['Tab','制表符'],
  semi:['Semicolon','分号'],pipe:['Pipe','竖线'],header:['First row as header','首行是表头'],
  copy:['Copy','复制'],copied:['Copied','已复制'],copyFail:['Use download','请下载文件'],
  jump:['Show me','定位问题'],download:['Download','下载'],fields:['Output columns','导出列'],
  select:['Uncheck a column to omit it, or edit its output name.','取消勾选可忽略此列，也能直接改输出列名。'],
  all:['All','全选'],none:['None','全不选'],reset:['Reset','重置'],original:['Source name','原列名'],
  rename:['Output name','输出列名'],blanks:['Empty cells','空单元格'],zeros:['Leading zeros','前导零'],
  limits:['How files are handled','处理方式与文件限制'],built:['Blood 0.0.28 · WebAssembly · MIT','Blood 0.0.28 · WebAssembly · MIT'],
  inspector:['Wasm inspector ↗','Wasm 检查器 ↗'],offline:['Download offline HTML ↓','下载离线 HTML ↓'],
  placeholder:['Paste CSV, TSV or a spreadsheet here','粘贴 CSV、TSV 或表格数据'],
  input:['Input table','原始表格'],output:['Converted output','转换结果'],filter:['Find column','搜索列名'],
  waiting:['Waiting for input','等待输入'],reading:['Reading locally…','正在本地处理…'],
  edited:['Pasted or edited text','粘贴或编辑的文本'],blank:['Unnamed','未命名'],
  left:['rows','条数据'],right:['columns','列'],row:['row','条数据'],column:['column','列'],
  preview:['Preview only · Copy or download for all data','仅显示预览，复制和下载包含全部内容'],
  json:['JSON array','JSON 数组'],jsonl:['JSON Lines','每行一个对象'],ts:['Row type','行类型'],
  ignored:['blank lines skipped','个空行已跳过'],
  privacy:['Processing runs in a local Web Worker. There are no upload or analytics requests. Clearing the input discards the worker and its table. Your clipboard and downloaded files remain under your control. Select only the fields you need and review the output before sharing.','数据在本地 Web Worker 中处理。没有上传或统计请求。清空后会终止 Worker 并丢弃表格，已复制或下载的内容仍由你管理。分享前请核对保留的列和内容。'],
  caps:['Use UTF-8 CSV or TSV up to 5 MiB, 250,000 cells and 2,048 columns. The header counts toward the limit. Physically blank lines are skipped and each costs one cell. Quoted empty fields are kept. Output is capped at 16 million UTF-16 units. Export Excel workbooks to UTF-8 CSV first.','支持 UTF-8 编码，文件最大 5 MiB、25 万个单元格、每行 2,048 列。表头计入限制。物理空行会跳过，每个空行按一个单元格计数。引号内的空字段会保留。输出最多 1,600 万个 UTF-16 码元。Excel 工作簿请先导出为 UTF-8 CSV。'],
  parsing:['Automatic detection counts unquoted separators in the first nonblank record. Choose the delimiter yourself for ambiguous data. Uploaded files preserve quoted line breaks. Editing or pasting text normalizes line breaks to LF. Blank counts refer to empty strings. Leading zeros count digit strings like 001, excluding a single 0.','自动识别依据第一条非空记录中未被引号包裹的分隔符数量。结果不准时请手动选择。上传时保留引号内的原始换行，粘贴或编辑后换行统一为 LF。空值按空字符串统计。前导零只统计 001 这类纯数字，不含单独的 0。'],
};
const options = new URLSearchParams(location.search);
let zh = options.get('lang') === 'zh' || (options.get('lang') !== 'en' && navigator.language.toLowerCase().startsWith('zh'));
const t = key => dictionary[key][zh ? 1 : 0];
const count = n => n.toLocaleString('en-US');
const rows = n => count(n) + ' ' + t(n === 1 ? 'row' : 'left');
const columns = n => count(n) + ' ' + t(n === 1 ? 'column' : 'right');
const delim = {',':'comma','\t':'tab',';':'semi','|':'pipe'};
const mimeName = {json:'JSON',jsonl:'JSONL',ts:'TypeScript'};
const demo = [
  'order_id,city,item,note\n00041,Oslo,Notebook,"Linen, blue"\n00042,Kyoto,Ink,\n00043,Lima,Pen,"Gift ""A"""',
  '订单号,城市,商品,备注\n00041,杭州,笔记本,"亚麻, 蓝色"\n00042,成都,墨水,\n00043,上海,钢笔,"礼盒""A"""',
];
const executable = URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}));
let format = 'json', fileName = '', contents = '', isDemo = false;
let worker, timer, deadline, resetCopy;
let readId = 0, outputId = 0;
let info = null, error = null, result = null, busy = false;
let originalNames = [], choices = [];

function describe() {
  $('filename').textContent = fileName || (contents ? t('edited') : t('input'));
  $('headline').textContent = mimeName[format];
  $('resultKind').textContent = t(format);
  for (const button of document.querySelectorAll('[data-format]')) button.setAttribute('aria-pressed',button.dataset.format === format);
  $('stats').textContent = info ? [rows(info.rows),columns(info.columns.length),t(delim[info.delimiter]),count(info.bytes) + ' B',
    info.skipped && count(info.skipped) + ' ' + t('ignored')].filter(Boolean).join(' · ') : busy ? t('reading') : t('waiting');
  $('summary').textContent = result ? (result.clipped ? t('preview') :
    [format === 'ts' ? '' : rows(result.rows),columns(result.columns),count(result.blob.size) + ' B'].filter(Boolean).join(' · ')) :
    busy ? t('reading') : '';
  $('fields').hidden = !info;
  if (info) {
    const sum = key => info.columns.reduce((s,c,i) => s + (choices[i].on ? c[key] : 0),0);
    $('count').textContent = count(choices.filter(c => c.on).length) + ' / ' + count(choices.length);
    $('quality').textContent = [t('blanks') + ' ' + count(sum('blanks')),t('zeros') + ' ' + count(sum('leadingZeros'))].join('  ·  ');
  }
  $('error').hidden = !error;
  $('error').querySelector('span').textContent = error ? explain(error.code,error.detail,zh) : '';
  $('jump').hidden = !(error?.detail?.field || error?.detail?.line);
  $('copy').disabled = $('save').disabled = !result || !result.blob.size;
  $('output').dataset.placeholder = busy ? t('reading') : error ? '' : t('output');
  document.body.dataset.state = busy ? 'busy' : error ? 'error' : result ? 'ready' : 'empty';
}
function translate() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  document.title = zh ? 'CSV 转 JSON · Blood CSV Lab' : 'CSV to JSON · Blood CSV Lab';
  $('lang').textContent = zh ? 'English' : '中文';
  $('lang').lang = zh ? 'en' : 'zh-CN';
  for (const n of document.querySelectorAll('[data-t]')) n.textContent = t(n.dataset.t);
  for (const key of ['input','output','filter']) $(key).setAttribute('aria-label',t(key));
  $('input').placeholder = t('placeholder');
  $('filter').placeholder = t('filter');
  $('help').replaceChildren(...['privacy','caps','parsing'].map(k => {
    const p = document.createElement('p');
    p.textContent = t(k);
    return p;
  }));
  drawColumns();
  describe();
}

function updateColumn(i) {
  const row = $('columns').children[i];
  const [enabled,name] = row.querySelectorAll('input');
  enabled.checked = choices[i].on;
  name.disabled = !enabled.checked;
  if (name.value !== choices[i].name) name.value = choices[i].name;
  name.setAttribute('aria-invalid',Boolean(error?.detail?.field === i + 1));
}
function filterColumns() {
  const query = $('filter').value.toLowerCase();
  for (const [i,row] of Array.from($('columns').children).entries()) {
    row.hidden = query && ![originalNames[i],choices[i].name].some(s => s.toLowerCase().includes(query));
  }
}
function drawColumns() {
  $('columns').replaceChildren();
  if (!info) return;
  $('filter').hidden = info.columns.length < 8;
  const list = document.createDocumentFragment();
  for (const [i,field] of info.columns.entries()) {
    const row = document.createElement('div');
    row.className = 'field';
    const label = document.createElement('label');
    const tick = document.createElement('input');
    tick.type = 'checkbox';
    tick.checked = choices[i].on;
    const title = document.createElement('span');
    title.textContent = field.name || (t('blank') + ' ' + (i+1));
    title.title = title.textContent;
    label.append(tick,title);
    const name = document.createElement('input');
    name.type = 'text';
    name.spellcheck = false;
    name.autocomplete = 'off';
    name.value = choices[i].name;
    name.disabled = !tick.checked;
    name.setAttribute('aria-label',t('rename') + ' ' + (i+1));
    name.setAttribute('aria-invalid',Boolean(error?.detail?.field === i+1));
    tick.onchange = () => { choices[i].on = tick.checked; updateColumn(i); queueRender(); };
    name.oninput = () => { choices[i].name = name.value; queueRender(145); };
    row.append(label,name);
    for (const [key,text] of [['blanks','blanks'],['leadingZeros','zeros']]) {
      const cell = document.createElement('span');
      cell.textContent = count(field[key]);
      cell.dataset.label = t(text);
      if (field[key]) cell.className = 'emphasis';
      row.append(cell);
    }
    list.append(row);
  }
  $('columns').append(list);
  filterColumns();
}
function highlight(text) {
  const out = document.createDocumentFragment();
  let pos = 0;
  // Only the generated preview is tokenized. User strings are always text nodes.
  for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"/g)) {
    const n = document.createElement('span');
    const end = match.index + match[0].length;
    n.textContent = match[0];
    n.className = text[end] === ':' ? 'key' : 'value';
    out.append(text.slice(pos,match.index),n);
    pos = end;
  }
  out.append(text.slice(pos));
  $('output').replaceChildren(out);
  $('output').scrollTo(0,0);
}
function resetResult() {
  clearTimeout(resetCopy);
  clearTimeout(timer);
  clearTimeout(deadline);
  outputId++;
  result = null;
  if (error?.detail?.field) $('columns').querySelector('[aria-invalid=true]')?.removeAttribute('aria-invalid');
  error = null;
  $('output').replaceChildren();
  $('copy').textContent = t('copy');
}
function stop() {
  worker?.terminate();
  worker = null;
  resetResult();
  info = null;
  busy = false;
  $('columns').replaceChildren();
  $('filter').value = '';
}
function failed(code,detail = {}) {
  clearTimeout(deadline);
  busy = false;
  result = null;
  error = {code,detail};
  if (detail.field && info) {
    $('fields').open = true;
    updateColumn(detail.field-1);
  }
  describe();
}
function watch() {
  clearTimeout(deadline);
  deadline = setTimeout(() => { stop(); failed('timeout'); },30000);
}
function queueRender(delay = 0) {
  if (!info || !worker) return describe();
  resetResult();
  busy = true;
  describe();
  timer = setTimeout(() => {
    watch();
    const mapping = choices.map(c => c.on ? c.name : null);
    worker.postMessage({task:'render',id:outputId,options:{format,mapping}});
  },delay);
}
function onResult({data,currentTarget}) {
  if (currentTarget !== worker || data.id !== undefined && data.id !== outputId) return;
  clearTimeout(deadline);
  if (data.kind === 'error') return failed(data.code,data.detail);
  if (data.kind === 'parsed') {
    info = data;
    const names = info.columns.map(c => c.name);
    if (names.length !== originalNames.length || names.some((name,i) => originalNames[i] !== name)) {
      choices = names.map(name => ({name,on:true}));
      originalNames = names;
    }
    drawColumns();
    return queueRender();
  }
  busy = false;
  result = data;
  highlight(data.preview);
  describe();
}
function parse(delay = 0,forget = false) {
  readId++;
  stop();
  if (forget || !contents) { originalNames = []; choices = []; }
  if (!contents) return describe();
  if (contents.length > 5 * 1024 * 1024) return failed('large');
  busy = true;
  describe();
  timer = setTimeout(() => {
    try {
      const separator = $('sep').value;
      worker = new Worker(executable);
      worker.onmessage = onResult;
      worker.onerror = event => {
        event.preventDefault();
        if (event.currentTarget === worker) { stop(); failed('worker'); }
      };
      watch();
      worker.postMessage({task:'parse',text:contents,options:{
        delimiter:separator === 'tab' ? '\t' : separator,header:$('header').checked,
      }});
    } catch { stop(); failed('worker'); }
  },delay);
}
function fill(text,name,demoMode = false) {
  isDemo = demoMode;
  contents = text;
  fileName = name;
  $('input').value = text;
  $('input').scrollTo(0,0);
  parse(0,true);
}
function example() {
  $('header').checked = true;
  $('sep').value = '';
  format = 'json';
  fill(demo[zh ? 1 : 0],zh ? '示例.csv' : 'orders.csv',true);
}
function repairExample() {
  // A public link selects a fixed example. No table data ever comes from the URL.
  const data = zh ? '编号,备注\n0001,"分成\n两行"\n0002,收货"地址' :
    'id,note\n0001,"two\nlines"\n0002,ship"today';
  fill(data,zh ? '修复示例.csv' : 'repair.csv');
}
async function load(files) {
  if (!files.length) return;
  const file = files[0];
  fill('',file.name);
  const version = readId;
  if (files.length !== 1) return failed('one');
  if (file.size > 5 * 1024 * 1024) return failed('large');
  busy = true;
  describe();
  try {
    const data = await file.arrayBuffer();
    if (readId !== version) return;
    const text = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data);
    if (text.includes('\0')) return failed('encoding');
    if (!text) return failed('empty');
    fill(text,file.name);
  } catch { if (readId === version) failed('encoding'); }
}
$('input').oninput = () => {
  fileName = '';
  isDemo = false;
  contents = $('input').value;
  parse(160);
};
$('example').onclick = example;
$('clear').onclick = () => { fill('',''); $('input').focus(); };
$('open').onclick = () => $('file').click();
$('file').onchange = () => { load(Array.from($('file').files)); $('file').value = ''; };
$('sep').onchange = $('header').onchange = () => { if (contents) parse(); };
$('filter').oninput = filterColumns;
$('lang').onclick = () => {
  zh = !zh;
  translate();
  if (isDemo && format === 'json' && choices.every((c,i) => c.on && c.name === originalNames[i]) &&
    $('header').checked && !$('sep').value) example();
};
for (const button of document.querySelectorAll('[data-format]')) button.onclick = () => {
  if (button.dataset.format === format) return;
  format = button.dataset.format;
  queueRender();
};
for (const id of ['all','none','reset']) $(id).onclick = () => {
  choices.forEach((choice,i) => {
    choice.on = id !== 'none';
    if (id === 'reset') choice.name = originalNames[i];
    updateColumn(i);
  });
  $('filter').value = '';
  filterColumns();
  queueRender();
};
$('jump').onclick = () => {
  const {field,index} = error.detail;
  if (field) {
    $('fields').open = true;
    $('filter').value = '';
    filterColumns();
    const name = $('columns').children[field-1].querySelector('input[type=text]');
    name.focus();
    name.select();
    return;
  }
  const input = $('input');
  const offset = contents.startsWith('\uFEFF') ? 1 : 0;
  const start = contents.slice(0,index+offset).replace(/\r\n?/g,'\n').length;
  input.focus();
  const width = input.value.codePointAt(start) > 65535 ? 2 : 1;
  input.setSelectionRange(start,start+width);
  const height = parseFloat(getComputedStyle(input).lineHeight);
  input.scrollTop = Math.max(0,height * (error.detail.line - 3));
  input.scrollLeft = Math.max(0,(error.detail.column - 10) * parseFloat(getComputedStyle(input).fontSize) * 0.6);
};
$('save').onclick = () => {
  if (!result) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(result.blob);
  const base = fileName.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_') || 'table';
  a.download = base + (format === 'ts' ? '.d.ts' : '.' + format);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),30000);
};
$('copy').onclick = async () => {
  if (!result) return;
  const version = outputId;
  const text = await result.blob.text();
  if (version !== outputId) return;
  let copied = false;
  try { await navigator.clipboard.writeText(text); copied = true; }
  catch {
    const tmp = document.createElement('textarea');
    tmp.className = 'clipboard';
    tmp.value = text;
    document.body.append(tmp);
    tmp.select();
    try { copied = document.execCommand('copy'); } catch { /* Use download instead. */ }
    tmp.remove();
  }
  if (version !== outputId) return;
  $('copy').textContent = t(copied ? 'copied' : 'copyFail');
  clearTimeout(resetCopy);
  resetCopy = setTimeout(() => $('copy').textContent = t('copy'),2300);
};
window.addEventListener('dragover',e => {
  if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); document.body.classList.add('dragging'); }
});
window.addEventListener('dragleave',e => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
window.addEventListener('drop',e => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  load(Array.from(e.dataTransfer.files));
});
translate();
if (options.get('example') === 'repair') repairExample();
else example();
