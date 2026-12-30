import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {parseTable,renderTable,readUtf8,TableError,maxInput} from './bridge.js';

const mod = new WebAssembly.Module(readFileSync(new URL('sheet.wasm',import.meta.url)));
const parse = (text, options = {}) => parseTable(mod,text,options);
const convert = (text,options) => renderTable(parse(text,options),options).text;
const object = (text,options) => JSON.parse(convert(text,options));
const error = (run,code,detail = {}) => assert.throws(run,e => {
  assert.ok(e instanceof TableError);
  assert.equal(e.code,code);
  for (const key in detail) assert.equal(e.detail[key],detail[key]);
  return true;
});

test('the real Wasm parser uses the specified JS callbacks', () => {
  assert.deepEqual(WebAssembly.Module.imports(mod).map(i => [i.module,i.name]).sort(),
    [['env','receive_cell'],['env','receive_row']]);
  assert.ok(WebAssembly.Module.exports(mod).some(e => e.name === 'convert' && e.kind === 'function'));
});
test('BOM, CRLF, Unicode and IDs survive a round trip', () => {
  assert.deepEqual(object('\uFEFF名字,代码\r\n猫,003\r\n'),[{名字:'猫',代码:'003'}]);
  assert.deepEqual(object('id,amount\r001,9223372036854775809'),[{id:'001',amount:'9223372036854775809'}]);
});
test('auto-detection respects quotes and ignores blank lines', () => {
  assert.deepEqual(object('\n\r\n"a,b";c\n"x""y";'),[{'a,b':'x"y',c:''}]);
  assert.deepEqual(object('name\tnote\nx\t"1\r\n2"'),[{name:'x',note:'1\r\n2'}]);
  assert.deepEqual(object('one|two\na|b'),[{one:'a',two:'b'}]);
  assert.deepEqual(object('a,b|note\nx|y',{delimiter:'|'}),[{'a,b':'x',note:'y'}]);
});
test('headerless files receive generated column names', () => {
  assert.deepEqual(object('1,2',{header:false}),[{col_1:'1',col_2:'2'}]);
});
test('header-only input produces zero records and a useful row type', () => {
  assert.deepEqual(object('a,b\n'),[]);
  assert.equal(convert('a,b\n',{format:'jsonl'}),'');
  assert.equal(convert('a,b\n',{format:'ts'}),'export type Row = {\n  "a": string;\n  "b": string;\n};\n');
});
test('JSONL encodes embedded line breaks in each physical output line', () => {
  assert.equal(convert('foo\n0\n1',{format:'jsonl'}),'{"foo":"0"}\n{"foo":"1"}');
  assert.deepEqual(convert('foo\n"hi\nworld"\n1',{format:'jsonl'}).split('\n').map(JSON.parse),[{foo:'hi\nworld'},{foo:'1'}]);
});
test('prototype keys and markup are ordinary string data', () => {
  const row = object('__proto__,constructor\none,<script>')[0];
  assert.equal(row.__proto__,'one');
  assert.equal(row.constructor,'<script>');
  assert.equal(Object.getPrototypeOf(row),Object.prototype);
});
test('numeric-looking keys keep source order in the serialized file', () => {
  assert.equal(convert('z,3,1\ny,0,1',{format:'jsonl'}),'{"z":"y","3":"0","1":"1"}');
});
test('empty and duplicate headers fail closed, with a way to repair them', () => {
  error(()=>object('a,a\n1,2'),'duplicate',{field:2,key:'a'});
  error(()=>object('a,\n1,2'),'blank',{field:2});
  assert.deepEqual(object('a,a,\n1,2,3',{mapping:['left','right',null]}),[{left:'1',right:'2'}]);
  error(()=>object('x,y\n1,2',{mapping:[null,null]}),'none');
  error(()=>object('x,y\n1,2',{mapping:['x']}),'mapping');
});
test('omitted data stays out of every output format', () => {
  const original = 'id,note,secret\n010,"a,b",omitme';
  for (const format of ['json','jsonl','ts']) {
    const out = convert(original,{mapping:['order','comment',null],format});
    assert.doesNotMatch(out,/secret|omitme|note|"id"/);
    assert.match(out,/"order"/);
  }
  assert.deepEqual(object(original,{mapping:['order','comment',null]}),[{order:'010',comment:'a,b'}]);
});
test('quality counts distinguish empty strings from zero, whitespace and decimals', () => {
  const data = parse('id,val\n0001,\n0, \n\n0.1,00\n,01\n');
  assert.equal(data.skipped,1);
  assert.deepEqual(data.columns,[{name:'id',blanks:1,leadingZeros:1},{name:'val',blanks:1,leadingZeros:2}]);
  assert.deepEqual(object('value\n""\n\n'),[{value:''}]);
});
test('a short row reports its physical start after embedded newlines', () => {
  error(()=>parse('a,b\n"x\ny",1\nz'),'width',{line:4,column:1,index:12,byte:13,actual:1,expected:2});
  error(()=>parse('a,b\n1,2,3'),'width',{line:2,actual:3,expected:2});
});
test('Blood diagnostics distinguish malformed quotes and index Unicode correctly', () => {
  error(()=>parse('a,b\n1,"bad'),'unclosed',{line:2,column:3,index:6});
  error(()=>parse('a,b\n😎北"x,x'),'bare',{line:2,column:3,byte:12,index:7});
  error(()=>parse('a,b\n猫,"hi"bad'),'trailing',{line:2,column:7,index:10});
  error(()=>parse('a,b\r\n1,"line\r\n2"z'),'trailing',{line:3,column:3});
});
test('encoding and format limits fail explicitly', () => {
  error(()=>readUtf8(new Uint8Array([0xc3,0x28])),'encoding');
  error(()=>readUtf8(new Uint8Array([0])),'encoding');
  error(()=>parse(''),'empty');
  error(()=>parse('\r\n\n'),'empty');
  error(()=>parse('a'.repeat(maxInput+1)),'large');
  error(()=>parse('猫'.repeat(1800000)),'large');
  error(()=>parse('abc',{delimiter:'?'}),'separator');
  error(()=>convert('abc',{format:'xml'}),'format');
});
test('exactly 5 MiB can cross memory growth and return to JS intact', () => {
  const data = parse('a\n' + 'x'.repeat(maxInput-2));
  assert.equal(data.bytes,maxInput);
  assert.equal(data.records[0][0].length,maxInput-2);
});
test('field and cell limits include the header and blank physical lines', () => {
  assert.equal(parse(Array(2048).fill('x').join(',')).columns.length,2048);
  error(()=>parse(Array(2049).fill('x').join(',')),'fields',{line:1});
  const data = 'a,b\n' + 'x,001\n'.repeat(124999);
  assert.equal(parse(data).records.length,124999);
  error(()=>parse(data + 'z,z'),'cells',{line:125001});
  error(()=>parse('\n'.repeat(250001)),'cells',{line:250001});
});
test('output growth is capped and column filtering can recover', () => {
  const data = parse('a,' + 'b'.repeat(10000) + '\n' + 'p,q\n'.repeat(1610));
  error(()=>renderTable(data),'output');
  assert.equal(renderTable(data,{mapping:['a',null]}).rows,1610);
});
test('generated quoted records round trip through all four delimiters', () => {
  const cells = ['x','',',',';','|','"','hello\nworld','\t','😸','0009','a"b','\uFEFFhi',' a ','xy\r\nz'];
  let state = 14;
  const cell = () => cells[(state = (state * 16807) % 2147483647) % cells.length];
  const quote = s => '"' + s.replaceAll('"','""') + '"';
  for (const delimiter of [',',';','\t','|']) {
    const input = Array.from({length:300},()=>Array.from({length:6},cell));
    const text = input.map(row=>row.map(quote).join(delimiter)).join('\r\n');
    assert.deepEqual(parse(text,{header:false}).records,input);
  }
});
const run = (args,input,script = 'blood-csv.mjs') => spawnSync(process.execPath,[script,...args],{input,encoding:'utf8'});
test('standalone CLI and source CLI agree on stdin, selection and JSONL', () => {
  for (const script of ['cli.mjs','blood-csv.mjs']) {
    const result = run(['--keep','id','--format','jsonl'],'id,user\n0001,X\n0002,Y',script);
    assert.equal(result.status,0,result.stderr);
    assert.equal(result.stdout,'{"id":"0001"}\n{"id":"0002"}\n');
  }
});
test('CLI check returns counts only and read errors produce no partial JSON', () => {
  const data = run(['--check'],'id|buyer\n001|Ada\n002|');
  assert.deepEqual(JSON.parse(data.stdout),{rows:2,columns:2,inputBytes:21,delimiter:'|',blankLinesSkipped:0,blankCells:1,leadingZeros:2});
  const invalid = run([],'one,two\nx,y\nbroken');
  assert.equal(invalid.status,1);
  assert.equal(invalid.stdout,'');
  assert.match(invalid.stderr,/Line 3/);
  assert.equal(run(['--keep','missing'],'id\n001').status,2);
});
