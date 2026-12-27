// Takes the pictures the READMEs show, from the built packages in a real browser. All the data is invented.
// `npm run build && node docs/screenshots.mjs`
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const images = join(here, 'images');

const COLUMNS = `columns:
  - { id: c_task, name: Task }
  - { id: c_who, name: Owner }
  - { id: c_stat, name: Status, type: task-status }
  - { id: c_prio, name: Priority, type: priority }
  - { id: c_due, name: Due, type: date }
  - { id: c_hrs, name: Hours, type: number }`;
const row = (id, task, who, status, priority, due, hours) =>
	`  - { id: ${id}, cells: { c_task: "${task}", c_who: ${who}, c_stat: ${status}, c_prio: ${priority}, c_due: "${due}", c_hrs: ${hours} } }`;
const ROWS = `rows:
${[
	row('r_1', 'Draft the **launch plan**', 'Ana', 'done', 'high', '2026-03-02', 6),
	row('r_2', 'Design the landing page', 'Ana', 'in-progress', 'high', '2026-03-09', 14),
	row('r_3', 'Write the `API` guide', 'Ben', 'in-progress', 'medium', '2026-03-11', 9),
	row('r_4', 'Record a short demo', 'Ben', 'todo', 'medium', '2026-03-16', 4),
	row('r_5', 'Collect early feedback', 'Chen', 'todo', 'low', '2026-03-23', 8),
].join('\n')}`;
const TABLE = `version: 2
title: Spring launch
theme: grid
${COLUMNS}
${ROWS}
merges:
  - { anchor: r_1.c_who, end: r_2.c_who }
  - { anchor: r_3.c_who, end: r_4.c_who }
styles:
  - { target: header, bg: "#e8f0fe", bold: true }
  - { target: r_2.c_task, bg: "#fef9c3" }
aggregate: [sum]`;
const KANBAN = `version: 2
title: Spring launch
${COLUMNS}
${ROWS.replace(/\*\*|`/g, '')}
views:
  - { id: v_1, name: Board, type: kanban, kanban: { groupByColId: c_prio } }
activeViewId: v_1`;

const HOST = `
import { parse, stringify } from 'yaml';
import { setYamlAdapter, mountEmbeds, placeholderHtml, setLanguageSource } from '@sdkxyx/rich-table-render';
import { editable } from '@sdkxyx/rich-table-editor';
setYamlAdapter({ parse: s => parse(s, { schema: 'core' }), stringify: v => stringify(v) });
setLanguageSource(() => 'en');
window.draw = async (source, canEdit) => {
	const el = document.getElementById('host');
	el.innerHTML = placeholderHtml(source);
	await mountEmbeds(document, canEdit ? { edit: editable({ onChange: () => {} }) } : {});
};`;

const bundle = await build({ stdin: { contents: HOST, resolveDir: root }, bundle: true, write: false, format: 'iife', platform: 'browser', logLevel: 'silent' });
mkdirSync(images, { recursive: true });
const browser = await chromium.launch();
try {
	const shoot = async (name, source, canEdit, act) => {
		const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 2, locale: 'en-US' });
		await page.setContent('<!doctype html><html lang="en"><body style="margin:0;font-family:Segoe UI,system-ui,sans-serif;background:#fff"><div id="shot" style="display:inline-block;min-width:760px;padding:24px 32px"><div id="host"></div></div></body></html>');
		for (const css of ['theme-defaults.css', 'rich-table.css']) await page.addStyleTag({ path: join(root, 'packages/render/dist', css) });
		await page.addScriptTag({ content: bundle.outputFiles[0].text });
		await page.evaluate(([s, e]) => window.draw(s, e), [source, canEdit]);
		await page.waitForTimeout(500);
		if (act) await act(page);
		await page.locator('#shot').screenshot({ path: join(images, name + '.png') });
		await page.close();
	};
	await shoot('table', TABLE, false);
	await shoot('kanban', KANBAN, false);
	// Editing: the pointer on the table brings up the toolbar and the selector strips, and a click opens the cell.
	await shoot('editing', TABLE, true, async page => {
		const cell = page.locator('tbody td', { hasText: 'Record a short demo' });
		await cell.hover();
		await page.waitForTimeout(700);
		await cell.click();
		await page.locator('.bt-cell-editor').waitFor();
		await page.waitForTimeout(400);
	});
} finally {
	await browser.close();
}
