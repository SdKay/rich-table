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

```bash
npm install @sdkxyx/rich-table-xlsx @sdkxyx/rich-table-editor @sdkxyx/rich-table-render @sdkxyx/rich-table-core yaml
```

Give the editing package's controller this kind of table. The whole of it, with the file held in memory and `data.xlsx` served beside the page:

```js
import { parse, stringify } from 'yaml';
import { setYamlAdapter } from '@sdkxyx/rich-table-core';
import { createDefaultHost, installDomExtensions } from '@sdkxyx/rich-table-render';
import { BlockController } from '@sdkxyx/rich-table-editor';
import { xlsxSourceKind } from '@sdkxyx/rich-table-xlsx/source';

setYamlAdapter({ parse: s => parse(s, { schema: 'core' }), stringify: v => stringify(v) });
installDomExtensions();

let bytes = await (await fetch('data.xlsx')).arrayBuffer();
const files = {
	read: async () => bytes,
	write: async (file, next) => { bytes = next; },
};

// The block in the note names the file; its rows are never in the note.
let source = 'version: 2\nxlsxSource:\n  path: data.xlsx\ncolumns: []\nrows: []';
const note = {
	path: 'note.md',
	where: () => ({ lineStart: 0, lineEnd: source.split('\n').length + 1 }),
	// The block itself is written only for its view size or a renamed file.
	replace: async (lines, text) => { source = text; return 'written'; },
};

const element = document.getElementById('table');
const controller = new BlockController({
	note,
	source,
	sourcePath: note.path,
	cacheKey: 'note.md:0',
	container: () => element,
	host: createDefaultHost(),
	sourceKinds: [xlsxSourceKind(files)],
});
await controller.render();
```

The page needs the two stylesheets of `@sdkxyx/rich-table-render`. A page that mounts tables with `mountEmbeds` can pass both `load` and `edit`: tables in the note are edited, and tables from a file are shown.

The note keeps only `xlsxSource`, the size of the view and the theme. Cell text, merges and the insertion, removal and order of rows and columns are written to the file; what a spreadsheet cannot hold is not offered.

## License

AGPL-3.0-only, copyright sdkxyx. The licence text is in `LICENSE`.

Using this package in your own page or app is free under the AGPL: if you serve a modified version to users, you offer them its source. To use it in a product without taking on those terms, a commercial licence is available. Write to sdkxyx@gmail.com or sdkxyx@qq.com.
