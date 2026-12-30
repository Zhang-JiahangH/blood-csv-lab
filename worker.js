// The DOM never receives the full record matrix. A local worker owns it until
// the user edits or clears the source, which terminates the worker.
let parsed;
self.onmessage = ({data}) => {
  try {
    if (data.task === 'parse') {
      parsed = null;
      const bytes = Uint8Array.from(atob('__WASM_BASE64__'),c => c.charCodeAt(0));
      parsed = parseTable(new WebAssembly.Module(bytes),data.text,data.options);
      const {columns,records,delimiter,skipped} = parsed;
      self.postMessage({kind:'parsed',columns,rows:records.length,delimiter,bytes:parsed.bytes,skipped});
      return;
    }
    if (!parsed) return;
    const {text,rows,columns} = renderTable(parsed,data.options);
    const mime = {json:'application/json',jsonl:'application/x-ndjson',ts:'text/plain'};
    const blob = new Blob([text],{type:mime[data.options.format] + ';charset=utf-8'});
    const limit = 64000;
    const clipped = text.length > limit;
    let preview = text;
    if (clipped) {
      const line = text.lastIndexOf('\n',limit);
      preview = text.slice(0,line > limit/2 ? line : limit) + '\n…';
    }
    self.postMessage({kind:'ready',id:data.id,rows,columns,blob,preview,clipped});
  } catch (error) {
    const known = error instanceof TableError;
    self.postMessage({kind:'error',id:data.id,code:known ? error.code : 'unknown',detail:known ? error.detail : {}});
  }
};
