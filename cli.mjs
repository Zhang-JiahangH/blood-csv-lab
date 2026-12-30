#!/usr/bin/env node
import {createReadStream} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {maxInput,parseTable,readUtf8,renderTable,TableError} from './bridge.js';
import {explain} from './messages.js';

const help = [
  'blood-csv [--format json|jsonl|ts] [--delimiter auto|comma|tab|semicolon|pipe]',
  '          [--no-header] [--keep NAME]... [--check] [FILE|-]',
  'Read one UTF-8 table from a file or stdin. Values remain strings.',
  'Repeat --keep for multiple columns. Selected columns retain input order.',
  'Use --check for a data quality summary instead of converted records.',
].join('\n');
const usage = message => { throw new TypeError(message); };
const names = {auto:'',comma:',',tab:'\t',semicolon:';',pipe:'|'};

async function input(file) {
  const stream = file && file !== '-' ? createReadStream(file) : process.stdin;
  let size = 0;
  const chunks = [];
  for await (const bytes of stream) {
    size += bytes.length;
    if (size > maxInput) throw new TableError('large');
    chunks.push(bytes);
  }
  return readUtf8(Buffer.concat(chunks));
}
async function main() {
  const {values,positionals} = parseArgs({allowPositionals:true,options:{
    help:{type:'boolean',short:'h'}, 'no-header':{type:'boolean'},
    check:{type:'boolean'}, format:{type:'string',default:'json'},
    delimiter:{type:'string',default:'auto'}, keep:{type:'string',multiple:true},
  }});
  if (values.help) return console.log(help);
  if (positionals.length > 1) usage('Expected a single file.');
  if (!Object.hasOwn(names,values.delimiter)) usage('Unknown delimiter.');
  if (!['json','jsonl','ts'].includes(values.format)) usage('Unknown format.');
  if (!positionals.length && process.stdin.isTTY) usage('Pass a file or pipe a table into stdin.');
  const data = await input(positionals[0]);
  const bytes = await readFile(new URL('sheet.wasm',import.meta.url));
  const wasm = await WebAssembly.compile(bytes);
  const table = parseTable(wasm,data,{delimiter:names[values.delimiter],header:!values['no-header']});
  const keep = new Set(values.keep);
  const mapping = table.columns.map(c => !keep.size || keep.has(c.name) ? c.name : null);
  if (keep.size) {
    const seen = new Set(table.columns.map(c => c.name));
    for (const name of keep) if (!seen.has(name)) usage('Unknown column ' + JSON.stringify(name));
  }
  const result = renderTable(table,{format:values.check ? 'ts' : values.format,mapping});
  if (values.check) {
    const selected = table.columns.filter((c,i) => mapping[i] !== null);
    const sum = key => selected.reduce((s,c) => s + c[key],0);
    console.log(JSON.stringify({rows:result.rows,columns:result.columns,inputBytes:table.bytes,
      delimiter:table.delimiter,blankLinesSkipped:table.skipped,blankCells:sum('blanks'),leadingZeros:sum('leadingZeros')}));
    return;
  }
  if (result.text) process.stdout.write(result.text + (result.text.endsWith('\n') ? '' : '\n'));
}
process.stdout.on('error',err => { if (err.code !== 'EPIPE') throw err; });
main().catch(err => {
  if (err instanceof TableError) {
    // Do not print private cell contents or terminal control characters.
    const d = {...err.detail};
    if (d.key) d.key = JSON.stringify(d.key).slice(1,-1);
    const message = explain(err.code,d).replace('Rename or deselect it below.','Edit the header or use --no-header.')
      .replace('Rename it below or turn off the header.','Edit the header or use --no-header.');
    console.error(message);
    process.exitCode = 1;
  } else {
    console.error(err.message + '\n' + help);
    process.exitCode = 2;
  }
});
