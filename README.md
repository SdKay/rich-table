# Rich Table

A `rich-table` fenced code block in a Markdown note is a table with merged cells, typed columns, sorting and filtering, frozen panes, multi-sheet workbooks and Kanban or calendar views. The block's YAML is the only data: every edit is written back to the note.

![A table with merged cells, status and priority columns and a sum row](https://raw.githubusercontent.com/SdKay/rich-table/master/docs/images/table.png)

These packages read, show and edit such blocks in any host:

| Package | What it does |
|---|---|
| [`@sdkxyx/rich-table-core`](https://www.npmjs.com/package/@sdkxyx/rich-table-core) | Reads and writes the block. No DOM. |
| [`@sdkxyx/rich-table-render`](https://www.npmjs.com/package/@sdkxyx/rich-table-render) | Draws a block in a web page, a web view or a static site. |
| [`@sdkxyx/rich-table-editor`](https://www.npmjs.com/package/@sdkxyx/rich-table-editor) | Lets a user edit the table and writes each change back. |
| [`@sdkxyx/rich-table-xlsx`](https://www.npmjs.com/package/@sdkxyx/rich-table-xlsx) | Tables whose rows come from an `.xlsx` file. |

Each package's page says how to use it.

![Editing: the toolbar, the row and column strips, and a cell open for typing](https://raw.githubusercontent.com/SdKay/rich-table/master/docs/images/editing.png)

## Develop

```bash
npm ci
npm run build                 # core → render → editor → xlsx
npm test                      # unit tests
npm run test:package          # the packed packages, as a consumer gets them
npm run test:package:browser  # the same in a real browser (needs `npx playwright install chromium`)
```

## License

AGPL-3.0-only. For a commercial licence, see the package pages.
