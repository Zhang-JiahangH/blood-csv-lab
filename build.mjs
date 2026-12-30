import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';

const source = async name => (await readFile(new URL(name,import.meta.url),'utf8')).replaceAll('\r\n','\n');
const binary = await readFile(new URL('sheet.wasm',import.meta.url));
const wasm = binary.toString('base64');
const expected = ['env.receive_cell','env.receive_row'];
const actual = WebAssembly.Module.imports(new WebAssembly.Module(binary)).map(i => i.module + '.' + i.name).sort();
if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('Unexpected host imports');
const licenses = await source('LICENSE') + '\n' + await source('ANOMALY-LICENSE');
const flatten = async filename => (await source(filename)).replace(/^export /gm,'');
const core = await flatten('bridge.js');
const messages = await flatten('messages.js');
const worker = core + '\n' + (await source('worker.js')).replace('__WASM_BASE64__',wasm);
const script = (messages + '\nconst workerCode = ' + JSON.stringify(worker) + ';\n' + await source('ui.js'))
  .replace(/<\/script/gi,'<\\/script');
const hash = createHash('sha256').update(script).digest('base64');
const styles = await source('style.css');
const html = (await source('template.html')).replace('__HASH__',hash)
  .replace('/* STYLES */',() => styles).replace('/* SCRIPT */',() => script);
await writeFile('blood-csv.html',html + '\n<!--\n' + licenses + '\n-->\n');

const cli = (await source('cli.mjs')).replace("import {readFile} from 'node:fs/promises';",'')
  .replace(/^import .* from '\.\/bridge.js';/m,() => core)
  .replace(/^import .* from '\.\/messages.js';/m,() => messages)
  .replace("await readFile(new URL('sheet.wasm',import.meta.url))","Buffer.from('" + wasm + "','base64')");
await writeFile('blood-csv.mjs',cli + '\n/*\n' + licenses + '\n*/\n');
