# @sdkxyx/rich-table-xlsx

A [rich-table](https://github.com/SdKay/rich-table#readme) block can take its rows from an `.xlsx` file (`xlsxSource`). This package reads that file, writes edits back to it, and exports a table as `.xlsx`.

The host says how a file is reached. Only `read` is required:

```js
const files = {
	resolve: (path, notePath) => path,       // optional: the file a block's path names
	read: async file => bytes,               // an ArrayBuffer
	write: async (file, bytes) => {},        // optional: without it the table is not edited
	watch: (file, on) => () => {},           // optional: call on.onChange() and on.onRename(newPath)
	open: file => {},                        // optional: open it in another program
	pick: choose => choose('data.xlsx'),     // optional: offered in an empty block
};
```

## Show

```bash
npm install @sdkxyx/rich-table-xlsx @sdkxyx/rich-table-render @sdkxyx/rich-table-core yaml
```

```js
import { mountEmbeds } from '@sdkxyx/rich-table-render';
import { xlsxLoader } from '@sdkxyx/rich-table-xlsx';

await mountEmbeds(document, { load: xlsxLoader(files), sourcePath: 'note.md' });
```

## Edit

Add `@sdkxyx/rich-table-editor` and give the controller the kind of table:

```js
import { BlockController } from '@sdkxyx/rich-table-editor';
import { xlsxSourceKind } from '@sdkxyx/rich-table-xlsx/source';

const controller = new BlockController({ note, source, sourcePath, cacheKey, container, host, sourceKinds: [xlsxSourceKind(files)] });
await controller.render();
```

The note keeps only `xlsxSource`, the size of the view and the theme. Cell text, merges and the insertion, removal and order of rows and columns are written to the file; what a spreadsheet cannot hold is not offered.

## License

AGPL-3.0-only, copyright sdkxyx. The licence text is in `LICENSE`.

Using this package in your own page or app is free under the AGPL: if you serve a modified version to users, you offer them its source. To use it in a product without taking on those terms, a commercial licence is available. Write to sdkxyx@gmail.com or sdkxyx@qq.com.
