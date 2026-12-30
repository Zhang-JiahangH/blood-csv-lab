# Blood CSV Lab

[Open the converter](https://zhang-jiahangh.github.io/blood-csv-lab/) · [Try an error](https://zhang-jiahangh.github.io/blood-csv-lab/?example=repair&lang=en) · [Offline HTML](https://github.com/Zhang-JiahangH/blood-csv-lab/releases/latest/download/blood-csv.html) · [CLI](https://github.com/Zhang-JiahangH/blood-csv-lab/releases/latest/download/blood-csv.mjs) · [简体中文](README.zh-CN.md)

Turn a CSV, TSV or pasted spreadsheet into JSON, JSON Lines or a TypeScript row type. **Keep IDs like `00041` intact, leave out columns and go straight to malformed quotes.** All conversion runs locally. The [Blood](https://github.com/anomalyco/blood) parser compiles to WebAssembly and runs in a browser worker or Node.

![Converting orders to JSON, with columns, blank counts and leading zeros shown below](docs/preview.png)

## Try it

1. Open the [orders example](https://zhang-jiahangh.github.io/blood-csv-lab/?lang=en). Uncheck `note`, rename `order_id` to `id` and switch to **JSONL**. Your selection also applies to **TypeScript**.
2. Open the [broken example](https://zhang-jiahangh.github.io/blood-csv-lab/?example=repair&lang=en). The first data row spans two lines. Click **Show me** and press Space to replace the stray quote on line 4. The output updates immediately.
3. Drop your own UTF-8 file. Choose a delimiter manually if the automatic guess is wrong. Change duplicate or blank column names in **Output columns**. For a file without a header, turn off **First row as header** to get `col_1`, `col_2` and so on.

To work offline, download [blood-csv.html](https://github.com/Zhang-JiahangH/blood-csv-lab/releases/latest/download/blood-csv.html) and open it directly. The page bundles its code, styles and parser. It needs a browser with WebAssembly and Web Workers. No analytics, storage or upload service is used by the app. A large preview is shortened at about 64,000 characters. Copy and Download use the full result. Check the selected columns before sharing.

## Run from a terminal

Download [blood-csv.mjs](https://github.com/Zhang-JiahangH/blood-csv-lab/releases/latest/download/blood-csv.mjs). Node 20.19+ is enough. No package install or separate Wasm file is required. The following commands use [orders.csv](examples/orders.csv) from the repository.

```sh
node blood-csv.mjs --check examples/orders.csv
node blood-csv.mjs --format jsonl --keep order_id --keep city examples/orders.csv
node blood-csv.mjs --format ts examples/orders.csv > orders.d.ts
printf 'id\tcity\n00041\tOslo\n' | node blood-csv.mjs --delimiter tab
```

The second command writes three lines to stdout.

```jsonl
{"order_id":"00041","city":"Oslo"}
{"order_id":"00042","city":"Kyoto"}
{"order_id":"00043","city":"Lima"}
```

| Option | Effect |
| --- | --- |
| `--format json`, `jsonl` or `ts` | Write a JSON array by default, one object per line, or a TypeScript `Row` type |
| `--delimiter auto`, `comma`, `tab`, `semicolon` or `pipe` | Detect the most frequent unquoted separator in the first nonblank record, or choose one |
| `--no-header` | Keep the first nonblank record and generate keys |
| `--keep NAME` | Repeat for the columns to keep. Input order is preserved |
| `--check` | Validate the input and selected headers, print counts and omit records. This does not check the size of an expanded JSON result |

Use a filename or stdin. The CLI buffers one bounded input and writes only after a successful conversion. Exit codes are 0 for success, 1 for a table error and 2 for an argument or I/O error. Diagnostics go to stderr. To rename a duplicate column use the browser UI or edit the source header.

## Data rules

- Values remain strings. Quoted delimiters, doubled quotes, quoted line breaks, CRLF and a leading UTF-8 BOM are supported. Leading zeros count digit sequences such as `001`, excluding a single `0`. Empty means a zero-length string.
- Physically blank lines are skipped. Explicit empty fields, including `""`, are preserved. Uneven rows, ambiguous output keys and malformed quotes stop conversion. Any error clears the previous export.
- Uploaded files retain line breaks inside quotes. Pasting or editing in the browser normalizes line breaks to LF. Export native Excel workbooks to UTF-8 CSV first. Numeric formatting already lost in a spreadsheet cannot be restored.
- The limits are **5 MiB input**, **250,000 cells** including the header and one per blank line, **2,048 fields per record**, and 16 million UTF-16 code units of output. The browser also imposes a 30-second limit per processing step.
- A new file resets the selected columns. Text edits with an unchanged header retain them. Review the result after changing the header or separator. An omitted field can still appear inside another column's text.

## How it works

The [Blood source](app/sheet.blood) calls the vendored [csv package](csv/) from [Blood 0.0.28](https://github.com/anomalyco/blood/tree/c3b7430d145ebedb7248e0b92a86780d14c8c211/pkg/csv). The module imports exactly two JavaScript functions. The [bridge](bridge.js) copies UTF-8 input, decodes each borrowed field immediately and turns the parser's byte offsets into editor selections. [Read the ABI walkthrough](docs/interop.md) or open [sheet.wasm](sheet.wasm) in the [Wasm inspector](https://zhang-jiahangh.github.io/blood-web-devtools/).

```sh
node build.mjs
node --test test.mjs
```

The build reads [sheet.wasm](sheet.wasm) and produces the two standalone files. After changing Blood, use Blood 0.0.28, a Wasm-capable Clang and wasm-ld. Set `BLOOD_CC` and `BLOOD_WASM_LD` if needed. The published module was built on macOS arm64 with WASI SDK 35.0.

```sh
blood build sheet.convert -o sheet.wasm --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
node build.mjs
node --test test.mjs
npm ci --ignore-scripts
npm run test:browser
```

Browser tests default to installed Chrome or `CHROME_PATH`. They verify a 12,000-row download, selection, duplicate-header repair, Unicode error positions and zero HTTP requests. [CI](.github/workflows/check.yml) checks the included Wasm, rebuilds both portable files and tests in Chrome and Playwright Firefox. To run the Firefox suite locally, use the commands below. Substitute `webkit` for `firefox` in both lines to test WebKit.

```sh
./node_modules/.bin/playwright-core install firefox
BLOOD_BROWSER=firefox npm run test:browser
```

Independent project. [MIT](LICENSE) for original code. [Anomaly's MIT license](ANOMALY-LICENSE) covers the vendored parser and linked runtime. Both notices are included in the portable files.
