# @sdkxyx/rich-table-core

Read, edit and write [Rich Table](https://github.com/SdKay/rich-table) blocks: a table kept as YAML in a fenced code block with the language `rich-table`. This package parses a block, applies editing operations to it and writes it back, and runs anywhere JavaScript does, with no editor or application around it. It needs no other package; `yaml` is an optional peer, see below.

## Use

```ts
import '@sdkxyx/rich-table-core/yaml'           // installs a YAML reader, see below
import { parse, applyOp, serialize } from '@sdkxyx/rich-table-core'

const doc = parse(blockText)             // the text between the fences
applyOp(doc, { type: 'insert-row', afterRowId: null, count: 2 })
const next = serialize(doc)              // the text to put back between the fences
```

- `parse` throws, rather than guess, when the block is empty, is not a table this version reads, or was written by a newer version.
- `applyOp` changes `doc` in place. An unknown operation, or an id the table does not have, throws before anything is changed. A multi-sheet block takes `sheetId` to name a sheet other than the active one.
- `findBlocks(note)` finds the `rich-table` blocks of a note. `editBlock(note, ops, index = 0)` applies one operation, or a list of them, to a block of the note and returns the whole note with only that block rewritten, the fence's indent kept.
- `readBlock(text)` tells what a block is without throwing: a table, empty, too new, or unreadable.

## The YAML reader

The package carries no YAML library. Importing `@sdkxyx/rich-table-core/yaml` installs [`yaml`](https://www.npmjs.com/package/yaml) (install it yourself; it is an optional peer dependency). To use another library, call `setYamlAdapter({ parse, stringify })` yourself.

Whatever reads the YAML must leave a date such as `2026-07-17` as text. A reader that turns it into a timestamp (YAML 1.1 mode of `yaml`, or `js-yaml`'s default) makes the first save rewrite every date cell.

Without an adapter installed, `parse` and `serialize` throw `No YAML adapter installed`.

## Formats

ESM and CommonJS, with types. Declarations resolve under `NodeNext`.

The declarations are ES module declarations. A TypeScript before 5.8 that compiles a CommonJS file (a `.cts`, or a `.ts` in a project without `"type": "module"` that uses `module: NodeNext`) refuses a static `import` of this package with `TS1479`, and `skipLibCheck` does not change that. Use TypeScript 5.8 or later, write the file as an ES module, or load the package with `await import(...)`.

One process that loads the package both ways, with `import` and with `require`, gets two separate copies, and an adapter installed in one is not seen by the other.

## For the other rich-table packages

`@sdkxyx/rich-table-core/internal` is what the packages that [draw](https://www.npmjs.com/package/@sdkxyx/rich-table-render), [edit](https://www.npmjs.com/package/@sdkxyx/rich-table-editor) and [load `.xlsx` files into](https://www.npmjs.com/package/@sdkxyx/rich-table-xlsx) tables use of the format: the table's types, the reducers, the reader and the writer. It is versioned with those packages and may change with them, so install them all at matching versions. A program that only reads and writes blocks wants the main entry.

## License

AGPL-3.0-only, copyright sdkxyx. The licence text is in `LICENSE`.

Using this package in your own program is free under the AGPL: if you serve a modified version to users, you offer them its source. To use it in a product without taking on those terms, a commercial licence is available. Write to sdkxyx@gmail.com or sdkxyx@qq.com.
