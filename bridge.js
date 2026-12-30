// This module is shared by the offline worker, CLI and data tests.
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
export const maxInput = 5 * 1024 * 1024;
const maxOutput = 16_000_000;
const separators = [',','\t',';','|'];

export class TableError extends Error {
  constructor(code, detail = {}) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

export function readUtf8(bytes) {
  if (bytes.byteLength > maxInput) throw new TableError('large');
  let text;
  try { text = decoder.decode(bytes); }
  catch { throw new TableError('encoding'); }
  if (text.includes('\0')) throw new TableError('encoding');
  return text;
}

export function guessSeparator(text) {
  text = text.replace(/^[\r\n]+/,'');
  let quoted = false;
  const counts = new Map(separators.map(c => [c,0]));
  for (const c of text) {
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === '\n' || c === '\r') break;
    if (counts.has(c)) counts.set(c, counts.get(c) + 1);
  }
  return [...counts].sort((a,b) => b[1] - a[1])[0][0];
}

// Blood positions are one-based UTF-8 bytes. Textarea selection uses UTF-16
// indices. Report a human-readable column in Unicode code points as well.
function position(data, line, byte) {
  const before = decoder.decode(data.subarray(0,Math.max(0,byte - 1)));
  const start = Math.max(before.lastIndexOf('\n'),before.lastIndexOf('\r')) + 1;
  let column = 1;
  for (const _ of before.slice(start)) column++;
  return {line,column,byte,index:before.length};
}

export function parseTable(module, text, {delimiter,header=true} = {}) {
  if (text.length > maxInput) throw new TableError('large');
  if (text.includes('\0')) throw new TableError('encoding');
  text = text.replace(/^\uFEFF/,'');
  if (!text.length) throw new TableError('empty');
  const data = encoder.encode(text);
  if (data.byteLength > maxInput) throw new TableError('large');
  if (!delimiter) delimiter = guessSeparator(text);
  if (!separators.includes(delimiter)) throw new TableError('separator');

  let row = [], columns, skipped = 0;
  const records = [];
  const env = {
    receive_cell(p,n) {
      // Field slices are borrowed. Decode before returning. An allocation can
      // invalidate any old view of memory, so obtain a fresh view per call.
      row.push(decoder.decode(new Uint8Array(wasm.memory.buffer,p >>> 0,n >>> 0)));
    },
    receive_row(line,byte) {
      const values = row;
      row = [];
      // The Blood parser distinguishes a physically blank line (zero fields)
      // from explicit empty fields such as "" and a row of delimiters.
      if (!values.length) { skipped++; return; }
      if (!columns) {
        columns = values.map((value,i) => ({
          name:header ? value : 'col_' + (i+1), blanks:0, leadingZeros:0,
        }));
        if (header) return;
      }
      if (columns.length !== values.length) {
        throw new TableError('width',{...position(data,line,byte),actual:values.length,expected:columns.length});
      }
      for (let i = 0; i < values.length; i++) {
        if (!values[i].length) columns[i].blanks++;
        if (/^0[0-9]+$/.test(values[i])) columns[i].leadingZeros++;
      }
      records.push(values);
    },
  };
  // A thrown callback discards the entire instance along with its temporary
  // allocations. No state or borrowed slices are reused across parses.
  const wasm = new WebAssembly.Instance(module,{env}).exports;
  wasm.__wasm_call_ctors?.();
  const ptr = wasm.blood_alloc(data.length,16) >>> 0;
  if (!ptr) throw new TableError('memory');
  new Uint8Array(wasm.memory.buffer,ptr,data.length).set(data);
  const code = wasm.convert(ptr,data.length,delimiter.charCodeAt(0));
  wasm.blood_free(ptr,data.length);
  if (code !== 0n) {
    const kind = Number(code >> 56n);
    const byte = Number(code >> 32n & 0xffffffn);
    const line = Number(code & 0xffffffffn);
    const reason = ['unknown','unclosed','bare','trailing','fields','field','cells','large'][kind];
    throw new TableError(reason || 'unknown',position(data,line,byte));
  }
  if (!columns) throw new TableError('empty');
  return {columns,records,delimiter,bytes:data.length,skipped};
}

function projection(table, mapping) {
  if (mapping === undefined) mapping = table.columns.map(c => c.name);
  if (!Array.isArray(mapping) || mapping.length !== table.columns.length) throw new TableError('mapping');
  const keys = new Set(), fields = [];
  for (const [index,name] of mapping.entries()) {
    if (name === null) continue;
    if (typeof name !== 'string' || !name.trim()) throw new TableError('blank',{field:index+1});
    if (keys.has(name)) throw new TableError('duplicate',{field:index+1,key:name.slice(0,48)});
    keys.add(name);
    fields.push({index,name});
  }
  if (!fields.length) throw new TableError('none');
  return fields;
}

// Every cell remains a string. Null is only a column selection instruction.
// Encode keys separately to preserve even numeric-looking column order.
// No data is assigned to object properties, including "__proto__".
export function renderTable(table, {format='json', mapping} = {}) {
  if (!['json','jsonl','ts'].includes(format)) throw new TableError('format');
  const fields = projection(table,mapping);
  const parts = [];
  let size = 0;
  const push = part => {
    size += part.length;
    if (size > maxOutput) throw new TableError('output');
    parts.push(part);
  };
  if (format === 'ts') {
    push('export type Row = {\n');
    for (const {name} of fields) {
      const key = JSON.stringify(name).replace(/[\u2028\u2029]/g,c => c === '\u2028' ? '\\u2028' : '\\u2029');
      push('  ' + key + ': string;\n');
    }
    push('};\n');
  } else {
    const pretty = format === 'json';
    const keys = fields.map(({name}) => JSON.stringify(name) + (pretty ? ': ' : ':'));
    if (pretty) push('[');
    for (const [i,row] of table.records.entries()) {
      const items = fields.map(({index},j) => keys[j] + JSON.stringify(row[index]));
      if (pretty) push((i ? ',\n' : '\n') + '  {\n    ' + items.join(',\n    ') + '\n  }');
      else push((i ? '\n' : '') + '{' + items.join(',') + '}');
    }
    if (pretty) push(table.records.length ? '\n]' : ']');
  }
  const text = parts.join('');
  return {text,rows:table.records.length,columns:fields.length};
}
