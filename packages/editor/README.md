# @sdkxyx/rich-table-editor

Lets a user edit [rich-table](https://github.com/SdKay/rich-table#readme) blocks in a web page or a web view, and writes each change back to the note. It draws through `@sdkxyx/rich-table-render` and reads and writes the block through `@sdkxyx/rich-table-core`.

```bash
npm install @sdkxyx/rich-table-editor @sdkxyx/rich-table-render @sdkxyx/rich-table-core yaml
```

## Use

A `BlockController` holds one block. You give it the block's text and a `BlockNote`: where the block is in its note, and how to replace its text. After a write, draw the block again with a new controller, as a note app does when a note changes.

```js
import { parse, stringify } from 'yaml';
import { setYamlAdapter } from '@sdkxyx/rich-table-core';
import { createDefaultHost, installDomExtensions } from '@sdkxyx/rich-table-render';
import { BlockController, injectSaved } from '@sdkxyx/rich-table-editor';

setYamlAdapter({ parse: s => parse(s, { schema: 'core' }), stringify: v => stringify(v) });
installDomExtensions();

const key = `${note.path}:0`;       // the same for this block each time it is drawn
const controller = new BlockController({
	note,                           // { path, where(), replace(lines, text) }
	source,                         // the text between the fences
	sourcePath: note.path,
	cacheKey: key,
	container: () => element,
	host: createDefaultHost(),
});
injectSaved(element, key);          // keeps the old picture while the new one is drawn
await controller.render();
```

Settings (single-click editing, the theme of new tables, hidden toolbar buttons), toolbar actions and tables whose rows come from elsewhere are optional; see `BlockControllerOptions`.

Call `controller.dispose()` when the block leaves the page. The page also needs the two stylesheets of `@sdkxyx/rich-table-render` (`rich-table.css` and `theme-defaults.css`).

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
