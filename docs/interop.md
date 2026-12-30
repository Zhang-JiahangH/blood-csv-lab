# How Blood passes CSV data to JavaScript

[The entry point](../app/sheet.blood) is a standalone Wasm library. The page and the command-line tool run the same module. JavaScript handles UI, UTF-8 conversion, column selection, width checks and JSON serialization. The vendored Blood library parses quoted fields and returns precise errors.

## Boundary

| Blood | Wasm / JS |
| --- | --- |
| `convert(data: [u8], delimiter: u8) -> u64` | Export `convert(ptr, length, delimiter)` returns a JS `bigint` |
| `Host.cell(data: [u8])` | Import `env.receive_cell(ptr, length)` borrows a field until the call returns |
| `Host.row(line: u32, offset: u32)` | Import `env.receive_row(line, byte)` ends a record, with one-based positions |
| `blood_alloc` and `blood_free` | Allocate the input buffer with alignment 16 and release it with the same byte length |

The module was compiled using `--target wasm32-unknown-unknown --emit cdylib`. Its package declares the two host callbacks and allows unresolved imports at link time. The build script checks the actual import list.

The [bridge](../bridge.js) instantiates a fresh module for each parse and calls `__wasm_call_ctors` if present. The field callback looks up `wasm.memory.buffer` each time, because memory may grow. It decodes the field before returning. After an exception the entire instance is discarded. The UI terminates the worker when the input changes and ignores stale render replies.

## Find the actual character

The return value is `0n` for success. An error packs the kind in the high 8 bits, the one-based byte offset in the next 24 bits and the one-based physical line in the low 32 bits. A 5 MiB input fits the offset range.

```js
const kind = Number(code >> 56n);
const byte = Number((code >> 32n) & 0xffffffn);
const line = Number(code & 0xffffffffn);
```

| Kind | Meaning |
| --- | --- |
| 1 | Unclosed quote |
| 2 | Bare quote in an unquoted field |
| 3 | Text after a closing quote |
| 4 | Too many fields on one record |
| 5 | Field too large |
| 6 | Total cell limit exceeded |
| 7 | Input limit exceeded |

Offsets are relative to UTF-8 data after removing a leading BOM. Decoding the bytes before an error gives the JavaScript UTF-16 selection index. The visible column counts Unicode code points. The editor also accounts for CRLF normalization and the removed BOM. Combining sequences may occupy a different number of visual cells.

## Inspect the compiled file

Use [Blood Web Devtools](https://github.com/Zhang-JiahangH/blood-web-devtools) v0.2.0 or newer. Open `sheet.wasm` in its inspector or run the CLI from an installation.

```sh
npx blood-web-devtools --module sheet.wasm --json
npx blood-web-devtools --types sheet.wasm > sheet.d.ts
```

Use `--module` because this library intentionally imports JavaScript callbacks. Browser islands built with the pinned blood-web v4 runtime have a different, zero-import interface. The generated types know that `convert` takes three numbers and returns a `bigint`. They cannot recover pointer ownership or names from the core Wasm signature.

The published module is 31,436 bytes. Its SHA-256 is `7ed72dbf152697bcf7d2aba613b0ed14c7847183d06d41683c650f502e738c3b`. Measurements refer to the checked-in artifact. Other toolchains may produce different binaries.
