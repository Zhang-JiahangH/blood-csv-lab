# Blood CSV Lab

[打开转换器](https://zhang-jiahangh.github.io/blood-csv-lab/?lang=zh) · [试试错误定位](https://zhang-jiahangh.github.io/blood-csv-lab/?example=repair&lang=zh) · [离线 HTML](https://github.com/Zhang-JiahangH/blood-csv-lab/releases/latest/download/blood-csv.html) · [单文件命令行工具](https://github.com/Zhang-JiahangH/blood-csv-lab/releases/latest/download/blood-csv.mjs) · [English](README.md)

把 CSV、TSV 或从电子表格复制的内容转换成 JSON、JSONL 或 TypeScript 行类型。编号 `00041` 按原样保留。导出之前可以选列、改列名，检查空值和带前导零的编号。解析由 Blood 编译的 Wasm 完成，在浏览器的独立 Worker 或 Node 中执行。

## 直接体验

1. [打开订单示例](https://zhang-jiahangh.github.io/blood-csv-lab/?lang=zh)，取消勾选“备注”，把“订单号”改成 `id`，切到 JSONL。TypeScript 视图也会沿用这套列设置。
2. [打开修复示例](https://zhang-jiahangh.github.io/blood-csv-lab/?example=repair&lang=zh)。第一条数据横跨两行。点击“定位问题”，按空格替换第 4 行的多余引号，右侧会立即重新生成结果。
3. 拖入自己的 UTF-8 文件，或从表格直接粘贴。没有表头时取消“首行是表头”，自动使用 `col_1`、`col_2` 作为键名。表头重名或空白时，在“导出列”里改名或取消勾选即可。

[下载 HTML](https://github.com/Zhang-JiahangH/blood-csv-lab/releases/latest/download/blood-csv.html) 后双击即可断网使用。浏览器需支持 WebAssembly 和 Web Worker。网页没有上传和统计接口，也不会将表格写入本地存储。预览最多显示约 64,000 个字符。复制和下载始终使用完整结果。更换文件会重置勾选项，直接编辑且表头不变时保留勾选项。分享前请复查导出内容。

## 在命令行处理文件

[下载 blood-csv.mjs](https://github.com/Zhang-JiahangH/blood-csv-lab/releases/latest/download/blood-csv.mjs)，用 Node.js 20.19 或更新版本运行。文件中已包含解析器，无需额外安装依赖。下面使用仓库中的[示例订单](examples/orders.csv)。

```sh
node blood-csv.mjs --check examples/orders.csv
node blood-csv.mjs --format jsonl --keep order_id --keep city examples/orders.csv
node blood-csv.mjs --format ts examples/orders.csv > orders.d.ts
printf 'id\tcity\n00041\tOslo\n' | node blood-csv.mjs --delimiter tab
```

- `--check` 检查输入和所选表头，输出行列数、空值和前导零等统计，省略数据记录。此命令不预估展开为 JSON 后的体积。
- `--format` 可选 `json`、`jsonl`、`ts`，默认输出 JSON 数组。`--keep` 可重复指定，按原表顺序导出。
- `--delimiter` 支持 `auto`、`comma`、`tab`、`semicolon` 和 `pipe`。自动识别时统计第一条非空记录中引号外的分隔符。`--no-header` 表示没有表头。
- 命令行一次读取一份文件，转换成功后才写出结果。返回码 0 表示成功，1 表示表格错误，2 表示参数或读写错误。错误信息写到 stderr。

## 边界和数据规则

支持 UTF-8 BOM、CRLF、引号内的分隔符和换行、成对双引号转义。所有单元格保留为字符串。空值按空字符串统计，前导零统计 `001` 这类数字字符串，单独一个 `0` 不计入。物理空行会跳过，明确填写的空字段如 `""` 会保留。上传文件时保留引号内的原始换行，粘贴或编辑后统一为 LF。

限制为 5 MiB 输入、25 万个单元格（包含表头，空行按一个计）、每条记录 2,048 个字段和 1,600 万个 UTF-16 码元的输出。浏览器中每次处理限时 30 秒。原生 Excel 工作簿请先导出为 UTF-8 CSV。表格软件已经去掉的前导零无法恢复。

## 代码与验证

[Blood 入口](app/sheet.blood) 调用随仓库提供的 [csv 包](csv/)，再通过两个 JS 回调交给 [bridge.js](bridge.js)。[互调说明](docs/interop.md) 记录了内存读写、错误位置编码和类型检查方式。使用内置的 `sheet.wasm` 重新生成 HTML 和命令行文件只需要 Node。

```sh
node build.mjs
node --test test.mjs
npm ci --ignore-scripts
npm run test:browser
```

修改 Blood 后需用 0.0.28 和支持 Wasm 的 Clang、wasm-ld 重新编译，命令见 [英文说明](README.md#how-it-works)。浏览器测试覆盖 12,000 行的完整下载、选列、改名、中文和表情的错误位置、移动端布局和网络请求。默认使用 Chrome。用 `./node_modules/.bin/playwright-core install firefox` 安装测试浏览器，再执行 `BLOOD_BROWSER=firefox npm run test:browser` 可测试 Firefox。两处都改成 `webkit` 即可测试 WebKit。

本项目独立维护。[原创代码使用 MIT 协议](LICENSE)。随附的 CSV 解析库及链接的 Blood 运行时使用 [Anomaly MIT 协议](ANOMALY-LICENSE)。
