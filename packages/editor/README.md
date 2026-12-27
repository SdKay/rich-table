# @sdkxyx/rich-table-editor

Lets a user edit [rich-table](https://github.com/SdKay/rich-table#readme) blocks in a web page or a web view, and writes each change back to the note. It draws through `@sdkxyx/rich-table-render` and reads and writes the block through `@sdkxyx/rich-table-core`.

![Editing: the toolbar, the row and column strips, and a cell open for typing](https://raw.githubusercontent.com/SdKay/rich-table/master/docs/images/editing.png)

```bash
npm install @sdkxyx/rich-table-editor @sdkxyx/rich-table-render @sdkxyx/rich-table-core yaml
```

## Use

A `BlockController` holds one block. You give it the block's text and a `BlockNote`, which is how it reaches the note:

- `path`: the note's name, as your app knows it.
- `where()`: the lines of the block's opening and closing fence, counted from 0, or `null` when the block is gone.
- `replace(lines, text)`: put `text` between those fences; resolve with `'written'`, or `'gone'` when there is no note to change.

A controller draws the text it was given. After a write, make a new one from the new text, as a note app does when a note changes. The whole of it, for a note held in a string:

```js
import { parse, stringify } from 'yaml';
import { setYamlAdapter, findBlocks, spliceBlock } from '@sdkxyx/rich-table-core';
import { createDefaultHost, installDomExtensions } from '@sdkxyx/rich-table-render';
import { BlockController, injectSaved } from '@sdkxyx/rich-table-editor';

setYamlAdapter({ parse: s => parse(s, { schema: 'core' }), stringify: v => stringify(v) });
installDomExtensions();

// The note. Here a string; in an app a file or a record.
let markdown = [
	'# Shopping',
	'',
	'```rich-table',
	'version: 2',
	'columns:',
	'  - { id: c_a, name: Item }',
	'rows:',
	'  - { id: r_1, cells: { c_a: bread } }',
	'```',
].join('\n');

const element = document.getElementById('table');
const key = 'shopping.md:0';   // the same for this block each time it is drawn
let controller;

const note = {
	path: 'shopping.md',
	where() {
		const [block] = findBlocks(markdown);
		return block ? { lineStart: block.start, lineEnd: block.end } : null;
	},
	async replace(lines, text) {
		markdown = spliceBlock(markdown, lines.lineStart, lines.lineEnd, text);
		draw();
		return 'written';
	},
};

async function draw() {
	controller?.dispose();
	element.replaceChildren();
	const [block] = findBlocks(markdown);
	controller = new BlockController({
		note,
		source: block.source,
		sourcePath: note.path,
		cacheKey: key,
		container: () => element,
		host: createDefaultHost(),
	});
	injectSaved(element, key);   // keeps the old picture while the new one is drawn
	await controller.render();
}

draw();
```

The page has a `<div id="table"></div>` and the two stylesheets of `@sdkxyx/rich-table-render` (`rich-table.css` and `theme-defaults.css`). Call `controller.dispose()` when the block leaves the page.

Settings (single-click editing, the theme of new tables, hidden toolbar buttons), toolbar actions and tables whose rows come from elsewhere are optional; see `BlockControllerOptions`.

## A page that already mounts tables

A page that draws with `mountEmbeds` or `watchEmbeds` passes `edit`, and gets each block's new text:

```js
import { mountEmbeds } from '@sdkxyx/rich-table-render';
import { editable } from '@sdkxyx/rich-table-editor';

await mountEmbeds(document, {
	edit: editable({ onChange: (text, { index }) => save(index, text) }),
});
```

`text` is what goes between the fences of the block at `index`. If `onChange` throws or rejects, the change is undone on screen.

## License

AGPL-3.0-only, copyright sdkxyx. The licence text is in `LICENSE`.

Using this package in your own page or app is free under the AGPL: if you serve a modified version to users, you offer them its source. To use it in a product without taking on those terms, a commercial licence is available. Write to sdkxyx@gmail.com or sdkxyx@qq.com.
