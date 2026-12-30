// Error values are displayed with textContent in the browser.
export function explain(code, d = {}, zh = false) {
  const line = d.line, col = d.column;
  const location = line ? (zh ? `第 ${line} 行，第 ${col} 列。` : `Line ${line}, column ${col}. `) : '';
  const messages = {
    large: ['Split the input into files up to 5 MiB.','文件超过 5 MiB，请拆分后处理。'],
    empty: ['Paste a table or choose a CSV file.','请粘贴表格或打开 CSV 文件。'],
    separator: ['Choose a supported delimiter.','请使用受支持的分隔符。'],
    encoding: ['Save the table as UTF-8 CSV or TSV. Binary workbooks are unsupported.','请将表格另存为 UTF-8 编码的 CSV 或 TSV，不支持二进制工作簿。'],
    width: [`Found ${d.actual} fields, expected ${d.expected}. Check the delimiter and quotes.`,`这一行有 ${d.actual} 个字段，应有 ${d.expected} 个。请核对分隔符和引号。`],
    unclosed: ['The opening quote has no closing quote.','缺少与起始引号对应的结束引号。'],
    bare: ['Unexpected quote in an unquoted field. Quote the entire field and double any internal quotes.','字段中出现孤立引号。请用引号包住整个字段，并把内部的双引号写成两个。'],
    trailing: ['Only a delimiter or a line break may follow a closing quote.','结束引号后只能接分隔符或换行符。'],
    fields: ['A record exceeds the limit of 2,048 fields.','单条记录超过 2,048 个字段。'],
    field: ['A single field is too large.','单个字段过长。'],
    cells: ['The input exceeds 250,000 cells, including the header.','总计超过 25 万个单元格，含表头。'],
    output: ['Output exceeds 16 million UTF-16 units. Deselect columns or split the input.','输出超过 1,600 万个 UTF-16 码元。请减少导出列或拆分文件。'],
    blank: [`Column ${d.field} needs a name. Rename it below or turn off the header.`,`第 ${d.field} 列名称为空。请在下方改名，或取消首行表头。`],
    duplicate: [`Column ${d.field} repeats “${d.key}”. Rename or deselect it below.`,`第 ${d.field} 列与“${d.key}”重名。请在下方改名或取消选中。`],
    none: ['Select at least one output column.','请至少选择一列。'],
    mapping: ['Columns changed. Check the selection.','列结构已经变化，请重新选择列。'],
    format: ['Unknown output format.','无法识别输出格式。'],
    memory: ['Wasm could not allocate memory. Try a smaller file.','Wasm 内存分配失败，请缩小文件。'],
    worker: ['Could not start the local worker. Try a current browser with WebAssembly enabled.','无法启动本地 Worker，请使用支持 WebAssembly 的新版浏览器。'],
    timeout: ['Conversion timed out. Try a smaller file.','转换超时，请缩小文件。'],
    one: ['Open one file at a time.','一次请选择一份文件。'],
    unknown: ['Conversion stopped. Check the file and try again.','转换中断，请检查文件后重试。'],
  };
  return location + (messages[code] || messages.unknown)[zh ? 1 : 0];
}
