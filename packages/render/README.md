# @sdkxyx/rich-table-render

Draw [Rich Table](https://github.com/SdKay/rich-table) blocks in a web page, a web view or a static site. A block is a fenced code block with the language `rich-table`; the page's Markdown pipeline leaves a placeholder where it was, and this package draws the table into it.

On its own this package only shows tables: a block is drawn and can be looked at, selected and copied from, and nothing writes to the note. To let a user change the tables, add `@sdkxyx/rich-table-editor` and pass `edit: editable({ onChange })` to `mountEmbeds`. Editing needs the module build: the script build (`embed.iife.js`) only shows.

![A table with merged cells, status and priority columns and a sum row](https://raw.githubusercontent.com/SdKay/rich-table/master/docs/images/table.png)

![The same rows as a Kanban board grouped by priority](https://raw.githubusercontent.com/SdKay/rich-table/master/docs/images/kanban.png)

## Install

```
npm install @sdkxyx/rich-table-render @sdkxyx/rich-table-core
```

The two are released together and must be the same version: the module build reads the format through the core package, so a page that mixes versions fails when it draws, not when it installs. The core package is an optional peer: a page that loads only the script build, or a build step that only writes placeholders, needs just this one.

## Use in a page

Load the stylesheets and the script build, leave a placeholder where each block is, and mount:

```html
<!doctype html>
<html lang="en">
<head>
  <link rel="stylesheet" href="theme-defaults.css">
  <link rel="stylesheet" href="rich-table.css">
</head>
<body>
  <div id="host"></div>
  <script src="embed.iife.js"></script>
  <script>
    const source = '---\nversion: 2\ncolumns:\n  - { id: c_a, name: Item }\nrows:\n  - { id: r_a, cells: { c_a: Rent } }\n---';
    document.getElementById('host').innerHTML = RichTable.placeholderHtml(source);
    RichTable.mountEmbeds(document);
  </script>
</body>
</html>
```

- `placeholderHtml(source)` is what a page's Markdown pipeline writes in place of a fence. `richTableFence(md)` does it for a `markdown-it` renderer: the engine reads the fence, so a `~~~` fence, a fence in a list and a code fence inside the block are handled as the engine handles them, and every other fence is drawn by the rule the engine had.
- `mountEmbeds(root)` finds the placeholders under `root` and draws a table into each. It resolves when every block is drawn.
- `watchEmbeds(root)` mounts again when the page changes (a preview that redraws, a router), without piling up mountings.
- The script build installs a YAML reader that leaves a date such as `2026-07-17` as text, and takes the interface language from `<html lang>`, then the browser's. A language with no dictionary is English.

## Use as a module

```ts
import { parse, stringify } from 'yaml';
import { setYamlAdapter, setLanguageSource, mountEmbeds, placeholderHtml } from '@sdkxyx/rich-table-render';

setYamlAdapter({ parse: s => parse(s, { schema: 'core' }), stringify: v => stringify(v) });
setLanguageSource(() => 'en');
```

The module build carries no YAML library: install `yaml` and give it the `core` schema, because the default one turns a date into a timestamp. Without an adapter, mounting throws.

A block can take its rows from a file (`xlsxSource`). Pass `load` to `mountEmbeds` to get them: `@sdkxyx/rich-table-xlsx` has `xlsxLoader(files)`. Without it such a block is shown as a note saying where its rows are.

## Write a host

A host is the app a page's tables are drawn in. The renderer asks it for what only the app can do (a menu, an icon, Markdown drawn as the app draws it); the package ships `createDefaultHost()` for a page with nothing of its own. A host that has more implements `Host`:

```ts
import type { Host, Scope } from '@sdkxyx/rich-table-render/host';
```

`@sdkxyx/rich-table-render/host` holds only types, so naming them loads no code. A host with its own tests runs the checks every `Host` has to pass, in a browser:

```ts
import { contract } from '@sdkxyx/rich-table-render/host/check';

const failures = await contract(myHost, driver, () => myScope(), tag => document.createElement(tag));
// [] when the host is sound; otherwise one line for each thing it gets wrong
```

`driver` is how the test acts on what the host shows, because a real host draws its own menu: `choose(menu, title)` picks an item as a user would, `dismiss(menu)` closes it as a click outside would, `endScope(scope)` ends what a scope holds. The default host passes the same checks, and is the reference for how.

## What a page gets

| Drawn and usable | Not offered |
|---|---|
| Table, merged cells, styles, themes, formulas' results, summary rows | Left toolbar, row and column selector strips |
| Kanban and calendar views | Filter funnels, zoom slider |
| Sheet tabs of a workbook, switching between them | Click-to-select, editing, the cell panel on click or double-click |
| Text selection, and Alt+drag over a range with the panel that copies it as Excel or Markdown | Anything that writes to the table |
| Status bar with row and column counts and the zoom value | |

A block the package cannot draw as a table is shown as a banner above the block as written, and never throws:

| Block | Shown |
|---|---|
| Written by a newer version of Rich Table | A banner saying so |
| Not a table this version reads (YAML that does not parse) | A banner with the reason |
| Rows from an `.xlsx` file or a task query (`xlsxSource`, `tasks`) | A banner saying the rows come from elsewhere |
| Empty | Nothing |

The banners for a newer block and for one that is not a table say "the installed plugin" and "upgrade the plugin", wording written for Obsidian. A page that is not Obsidian says its own, and leaves out what it does not mind:

```js
RichTable.mountEmbeds(document, {
  messages: {
    tooNew: (found, supported) => `This page reads format ${supported}; the note was written in ${found}.`,
    unreadable: () => 'This block is not a table this page reads.',
  },
});
```

The declarations are ES module declarations. A TypeScript before 5.8 that compiles a CommonJS file (a `.cts`, or a `.ts` in a project without `"type": "module"` that uses `module: NodeNext`) refuses a static `import` of this package with `TS1479`, and `skipLibCheck` does not change that. Use TypeScript 5.8 or later, write the file as an ES module, or load the package with `await import(...)`.

## Files

`dist/embed.iife.js` (script build, global `RichTable`), `dist/embed.js` (module build), `dist/rich-table.css`, `dist/theme-defaults.css`, `dist/placeholder.*` (finding fences, no DOM), `dist/assets.*` (for Node: the absolute paths of the stylesheet, the defaults and the script, so a build step can copy them).

The stylesheet reads its colours from variables named as Obsidian names them. `theme-defaults.css` gives each a value for a page that has none, with no specificity, so any rule of the page's on the same elements wins without `!important`; a host maps its own variables onto those names.

## License

AGPL-3.0-only, copyright sdkxyx. The licence text is in `LICENSE`.

Using this package in your own page or site is free under the AGPL: if you serve a modified version to users, you offer them its source. To use it in a product without taking on those terms, a commercial licence is available. Write to sdkxyx@gmail.com or sdkxyx@qq.com.
