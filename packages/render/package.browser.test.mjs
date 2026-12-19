// The embed package as a page gets it: built, packed, installed into an empty project, and its script build and stylesheets
// loaded by a real browser. It needs the browser Playwright installs, so it runs with the browser tests and not with
// `npm run test:package`: `npm run test:package:browser`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, existsSync, symlinkSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
// Windows has no `npm` that can be spawned without a shell: run npm's own script, which `npm run` names.
const run = (cmd, args, cwd) => {
	const [file, argv] = cmd === 'npm' && process.env.npm_execpath ? [process.execPath, [process.env.npm_execpath, ...args]] : [cmd, args];
	return execFileSync(file, argv, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
};

const BLOCK = '---\nversion: 3\nactive_sheet: s_1\nsheets:\n  - id: s_1\n    name: One\n    columns:\n      - { id: c_a, name: A }\n    rows:\n      - { id: r_a, cells: { c_a: "2026-07-17" } }\n  - id: s_2\n    name: Two\n    columns:\n      - { id: c_a, name: A }\n    rows:\n      - { id: r_a, cells: { c_a: other } }\n---\n';

const project = mkdtempSync(join(tmpdir(), 'rich-table-render-browser-'));
process.on('exit', () => rmSync(project, { recursive: true, force: true }));
const pkg = () => join(project, 'node_modules/@sdkxyx/rich-table-render');

// Its own installation: the two test files do not depend on one another's order or share a directory.
test('the package builds, packs and installs into an empty project', () => {
	run(process.execPath, [join(here, '../core/build.mjs')], root);
	run(process.execPath, [join(here, 'build.mjs')], root);
	const corePacked = run('npm', ['pack', '--pack-destination', project, '--silent'], join(here, '../core')).trim().split('\n').pop();
	const packed = run('npm', ['pack', '--pack-destination', project, '--silent'], here).trim().split('\n').pop();
	writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'consumer', version: '1.0.0', private: true, type: 'module' }));
	run('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--ignore-scripts', join(project, corePacked), join(project, packed)], project);
	assert.ok(existsSync(join(pkg(), 'dist/embed.iife.js')));
});

test('a page that loads only the script build and the stylesheet draws a workbook and switches its sheets', async () => {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors = [];
		page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
		await page.setContent('<!doctype html><body><div id="host"></div></body>');
		await page.addStyleTag({ path: join(pkg(), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(pkg(), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(pkg(), 'dist/embed.iife.js') });
		await page.evaluate(async block => {
			document.getElementById('host').innerHTML = window.RichTable.placeholderHtml(block);
			await window.RichTable.mountEmbeds(document);
		}, BLOCK);
		assert.equal(await page.locator('.bt-sheet-tab').allInnerTexts().then(t => t.join(',')), 'One,Two');
		assert.equal(await page.locator('tbody td').first().innerText(), '2026-07-17', 'a date stays text: the script build reads YAML with the core schema');
		await page.locator('.bt-sheet-tab', { hasText: 'Two' }).click();
		await page.waitForFunction(() => document.querySelector('tbody td')?.textContent === 'other');
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
});

test('a host that bundles the module build installs its own YAML reader and language, and the block is drawn', async () => {
	// The repository's own yaml package stands in for what a host would install (the test stays off the network).
	symlinkSync(join(root, 'node_modules/yaml'), join(project, 'node_modules/yaml'), 'dir');
	writeFileSync(join(project, 'host.mjs'), `
		import { parse, stringify } from 'yaml';
		import { setYamlAdapter, setLanguageSource, mountEmbeds, placeholderHtml } from '@sdkxyx/rich-table-render';
		setYamlAdapter({ parse: s => parse(s, { schema: 'core' }), stringify: v => stringify(v) });
		setLanguageSource(() => 'en');
		window.draw = async block => { document.getElementById('host').innerHTML = placeholderHtml(block); await mountEmbeds(document); };
	`);
	await build({ entryPoints: [join(project, 'host.mjs')], outfile: join(project, 'host.bundle.js'), bundle: true, format: 'iife', platform: 'browser', absWorkingDir: project, logLevel: 'silent' });
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors = [];
		page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
		await page.setContent('<!doctype html><body><div id="host"></div></body>');
		await page.addStyleTag({ path: join(pkg(), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(pkg(), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(project, 'host.bundle.js') });
		await page.evaluate(block => window.draw(block), BLOCK);
		assert.equal(await page.locator('.bt-sheet-tab').allInnerTexts().then(t => t.join(',')), 'One,Two', 'the block was read with the host\'s YAML reader, not shown as unreadable');
		assert.equal(await page.locator('tbody td').first().innerText(), '2026-07-17');
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
});

test('the YAML reader installed through the core package is the one the drawing package reads: there is one copy of the format', async () => {
	writeFileSync(join(project, 'one-slot.mjs'), `
		import { parse, stringify } from 'yaml';
		import { setYamlAdapter } from '@sdkxyx/rich-table-core';
		import { setLanguageSource, mountEmbeds, placeholderHtml } from '@sdkxyx/rich-table-render';
		setYamlAdapter({ parse: s => parse(s, { schema: 'core' }), stringify: v => stringify(v) });
		setLanguageSource(() => 'en');
		window.draw = async block => { document.getElementById('host').innerHTML = placeholderHtml(block); await mountEmbeds(document); };
	`);
	await build({ entryPoints: [join(project, 'one-slot.mjs')], outfile: join(project, 'one-slot.bundle.js'), bundle: true, format: 'iife', platform: 'browser', absWorkingDir: project, logLevel: 'silent' });
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors = [];
		page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
		await page.setContent('<!doctype html><body><div id="host"></div></body>');
		await page.addStyleTag({ path: join(pkg(), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(pkg(), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(project, 'one-slot.bundle.js') });
		await page.evaluate(block => window.draw(block), BLOCK);
		assert.equal(await page.locator('tbody td').first().innerText(), '2026-07-17');
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
});

test('a page that is not Obsidian can hand a drawing over to the one that replaces it, through the internal entry', async () => {
	writeFileSync(join(project, 'handover.mjs'), `
		import { installDomExtensions } from '@sdkxyx/rich-table-render';
		import { saveForRebuild, injectSaved, commitDrawing, applyThemeClass, forgetRebuild, savedFor } from '@sdkxyx/rich-table-render/internal';
		installDomExtensions();
		window.handOver = () => {
			const old = document.createElement('div');
			old.innerHTML = '<div class="bt-render-root bt-theme-grid"><span contenteditable="true">draft</span></div>';
			const root = old.firstChild;
			applyThemeClass(root, 'academic');
			saveForRebuild(old, root, 'k');
			const next = document.body.appendChild(document.createElement('div'));
			injectSaved(next, 'k');
			const standIn = next.innerHTML;
			const drawn = createDiv();
			drawn.createDiv({ cls: 'bt-render-root', text: 'new' });
			const swaps = [];
			commitDrawing(next, drawn, 'k', { begin: () => swaps.push('begin'), end: () => swaps.push('end') });
			forgetRebuild('k');
			return { standIn, after: next.textContent, swaps, kept: savedFor('k') !== undefined };
		};
	`);
	await build({ entryPoints: [join(project, 'handover.mjs')], outfile: join(project, 'handover.bundle.js'), bundle: true, format: 'iife', platform: 'browser', absWorkingDir: project, logLevel: 'silent' });
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors = [];
		page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
		await page.setContent('<!doctype html><body></body>');
		await page.addScriptTag({ path: join(project, 'handover.bundle.js') });
		assert.deepEqual(await page.evaluate(() => window.handOver()), {
			standIn: '<div class="bt-render-root bt-theme-academic"><span contenteditable="false">draft</span></div>',
			after: 'new', swaps: ['begin', 'end'], kept: false,
		});
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
});

test('the checks a host author runs on a Host pass for the default Host, driven through the page as a user would', async () => {
	writeFileSync(join(project, 'check.mjs'), `
		import { createDefaultHost, createScope } from '@sdkxyx/rich-table-render';
		import { contract } from '@sdkxyx/rich-table-render/host/check';
		const items = () => [...document.querySelectorAll('.bt-cp-item')];
		window.check = () => contract(createDefaultHost(), {
			choose: (menu, title) => { const row = items().find(r => r.textContent.replace('✓ ', '') === title); if (!row) return false; row.click(); return true; },
			dismiss: () => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
			endScope: scope => scope.end(),
			settled: () => new Promise(r => setTimeout(r, 5)),
		}, () => createScope(), tag => document.createElement(tag));
	`);
	await build({ entryPoints: [join(project, 'check.mjs')], outfile: join(project, 'check.bundle.js'), bundle: true, format: 'iife', platform: 'browser', absWorkingDir: project, logLevel: 'silent' });
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors = [];
		page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
		await page.setContent('<!doctype html><body></body>');
		await page.addScriptTag({ path: join(project, 'check.bundle.js') });
		assert.deepEqual(await page.evaluate(() => window.check()), [], 'every check of the contract holds');
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
});

test('the checks name what a Host gets wrong: a menu that never says it has gone is reported', async () => {
	writeFileSync(join(project, 'broken.mjs'), `
		import { createDefaultHost, createScope } from '@sdkxyx/rich-table-render';
		import { contract } from '@sdkxyx/rich-table-render/host/check';
		const items = () => [...document.querySelectorAll('.bt-cp-item')];
		window.check = () => {
			const host = createDefaultHost();
			const menu = host.menu.bind(host);
			host.menu = () => { const m = menu(); m.onHide = () => m; return m; };
			return contract(host, {
				choose: (m, title) => { const row = items().find(r => r.textContent.replace('✓ ', '') === title); if (!row) return false; row.click(); return true; },
				dismiss: () => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
				endScope: scope => scope.end(),
				settled: () => new Promise(r => setTimeout(r, 5)),
			}, () => createScope(), tag => document.createElement(tag));
		};
	`);
	await build({ entryPoints: [join(project, 'broken.mjs')], outfile: join(project, 'broken.bundle.js'), bundle: true, format: 'iife', platform: 'browser', absWorkingDir: project, logLevel: 'silent' });
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		await page.setContent('<!doctype html><body></body>');
		await page.addScriptTag({ path: join(project, 'broken.bundle.js') });
		const failures = await page.evaluate(() => window.check());
		assert.ok(failures.includes('onHide runs once when an item is chosen'), `reported: ${JSON.stringify(failures)}`);
	} finally { await browser.close(); }
});

// A scope belongs to one drawing and ends when the next one starts. If it outlived the drawing, a block switched between
// sheets or redrawn would keep the listeners of every drawing before it until the page was left.
test('drawing a block again does not leave the listeners of the earlier drawings behind', async () => {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		await page.setContent('<!doctype html><body><div id="host"></div></body>');
		await page.addStyleTag({ path: join(pkg(), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(pkg(), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(pkg(), 'dist/embed.iife.js') });
		const samples = await page.evaluate(async block => {
			const live = [];
			const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener;
			const watched = t => t === document || t === window || t === document.body;
			EventTarget.prototype.addEventListener = function (type, h, c) { if (watched(this)) live.push({ type, h, target: this }); return add.call(this, type, h, c); };
			EventTarget.prototype.removeEventListener = function (type, h, c) { const i = live.findIndex(e => e.target === this && e.type === type && e.h === h); if (i >= 0) live.splice(i, 1); return rem.call(this, type, h, c); };
			const host = document.getElementById('host');
			host.innerHTML = RichTable.placeholderHtml(block);
			await RichTable.mountEmbeds(document);
			const out = [live.length];
			for (let i = 0; i < 12; i++) {
				host.querySelectorAll('.bt-sheet-tab-label')[i % 2 === 0 ? 1 : 0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
				await new Promise(r => setTimeout(r, 30));
				out.push(live.length);
			}
			return out;
		}, BLOCK);
		assert.ok(samples[0] > 0, 'the drawing registers listeners at all, or this proves nothing');
		assert.deepEqual([...new Set(samples)], [samples[0]], `the count stays where it began: ${samples.join(' ')}`);
	} finally { await browser.close(); }
});

// The words of two banners are the Obsidian plugin's ("upgrade the plugin"); a page that is not Obsidian says its own.
test('a page can say its own words for a block that is too new or cannot be read, and the default words stay for one that does not', async () => {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		await page.setContent('<!doctype html><html lang="en"><body><div id="a"></div><div id="b"></div><div id="c"></div></body></html>');
		await page.addStyleTag({ path: join(pkg(), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(pkg(), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(pkg(), 'dist/embed.iife.js') });
		const text = await page.evaluate(async () => {
			const tooNew = '---\nversion: 99\ncolumns: []\nrows: []\n---';
			const bad = '---\nversion: 2\ncolumns: [unclosed\n---';
			const draw = async (id, source, options) => { const el = document.getElementById(id); el.innerHTML = RichTable.placeholderHtml(source); await RichTable.mountEmbeds(el, options); return el.textContent; };
			const own = { messages: { tooNew: (found, supported) => `Newer format ${found}; this site reads ${supported}.`, unreadable: () => 'Not a table this site reads.' } };
			return { defaultTooNew: await draw('a', tooNew), ownTooNew: await draw('b', tooNew, own), ownUnreadable: await draw('c', bad, own) };
		});
		assert.match(text.defaultTooNew, /installed plugin/, 'with no words of its own, the page gets the ones the package has always had');
		assert.match(text.ownTooNew, /Newer format 99; this site reads \d+\./);
		assert.ok(!/plugin/.test(text.ownTooNew), 'its words replace the package\'s, they are not added to them');
		assert.match(text.ownUnreadable, /Not a table this site reads\./);
	} finally { await browser.close(); }
});

// A page that can write back gives `edit.onChange` and gets the block's new text, whole, after each change the user makes.
// It never sees an operation: the package applies it, checks it and writes the block, so the page keeps one thing, the text.
const EDITABLE_BLOCK = '---\nversion: 2\ncolumns:\n  - { id: c_a, name: Item }\n  - { id: c_b, name: When, type: date }\nrows:\n  - { id: r_a, cells: { c_a: Rent, c_b: "2026-07-17" } }\n  - { id: r_b, cells: { c_a: Food, c_b: "2026-07-18" } }\n---';

test('a page that can write back gets the block\'s new text after the user edits a cell, and a date stays a date', async () => {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors = [];
		page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
		await page.setContent('<!doctype html><html lang="en"><body><div id="host"></div></body></html>');
		await page.addStyleTag({ path: join(pkg(), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(pkg(), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(pkg(), 'dist/embed.iife.js') });
		await page.evaluate(async block => {
			window.__written = [];
			document.getElementById('host').innerHTML = window.RichTable.placeholderHtml(block, 0);
			await window.RichTable.mountEmbeds(document, { edit: { onChange: (text, ctx) => { window.__written.push({ text, index: ctx.index }); } } });
		}, EDITABLE_BLOCK);
		await page.locator('tbody tr').nth(0).locator('td').nth(0).hover();
		await page.waitForTimeout(700);
		await page.locator('tbody tr').nth(0).locator('td').nth(0).click();
		await page.waitForTimeout(500);
		await page.keyboard.press('Control+A');
		await page.keyboard.type('Rent and bills');
		await page.keyboard.press('Enter');
		await page.waitForFunction(() => window.__written.length > 0, null, { timeout: 5000 });
		const written = await page.evaluate(() => window.__written);
		assert.equal(written[0].index, 0, 'it says which block of the page changed');
		assert.match(written[0].text, /Rent and bills/, 'the cell holds what was typed');
		assert.match(written[0].text, /2026-07-17/, 'the date is still text, not a timestamp');
		assert.match(written[0].text, /Food/, 'the rest of the block is as it was');
		assert.ok(written[0].text.startsWith('---\n') && written[0].text.trimEnd().endsWith('---'), 'it is a whole block, fences included');
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
});

// What a page that only reads gets, stated once so the README and the tests say the same: a block is drawn and can be looked at,
// selected and copied, and nothing in it offers to change the table. The renderer asks `edits.can(...)` before it builds any
// control that writes, and the embed layer gives it none.
const READ_ONLY_BLOCK = [
	'---', 'version: 2', 'title: Looking', 'theme: grid', 'columns:',
	'  - { id: c_a, name: Item }', '  - { id: c_b, name: Status, type: task-status }', '  - { id: c_c, name: Amount }',
	'rows:',
	"  - { id: r_a, cells: {c_a: Rent, c_b: todo, c_c: '3000'} }",
	"  - { id: r_b, cells: {c_a: Dining, c_b: done, c_c: '1500'} }",
	"  - { id: r_c, cells: {c_a: Transport, c_b: in-progress, c_c: '400'} }",
	'aggregate: [sum]', '---',
].join('\n');

test('a page that only reads can look at a block and select and copy from it, and is offered nothing that writes', async () => {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
		const errors = [];
		page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
		await page.setContent('<!doctype html><html lang="en"><body><div id="host" style="width:760px"></div></body></html>');
		await page.addStyleTag({ path: join(pkg(), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(pkg(), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(pkg(), 'dist/embed.iife.js') });
		await page.evaluate(async block => { document.getElementById('host').innerHTML = window.RichTable.placeholderHtml(block); await window.RichTable.mountEmbeds(document); }, READ_ONLY_BLOCK);
		await page.waitForSelector('.bt-table');

		// Looking: the table, the summary row, the status bar in the page's language (`<html lang>`).
		assert.equal(await page.locator('tbody tr').count(), 4, 'three rows and the summary row');
		assert.match(await page.locator('.bt-status-bar').innerText(), /3 rows × 3 cols/, 'the status bar speaks the language the page declares');
		assert.match(await page.locator('.bt-status-bar').innerText(), /100%/);

		// Nothing that writes: no toolbar, no selector strips, no filter funnels, no zoom slider, no editor.
		for (const sel of ['.bt-ctrl-btn', '.bt-col-selector', '.bt-row-selector', '.bt-filter-btn', '.bt-status-zoom-slider', '.bt-cell-editor'])
			assert.equal(await page.locator(sel).count(), 0, `${sel} is not offered to a page that cannot write`);

		// A click and a double click change nothing and open nothing.
		await page.locator('tbody td').first().click();
		await page.locator('tbody td').first().dblclick();
		await page.locator('thead th').nth(1).click({ button: 'right' });
		await page.waitForTimeout(300);
		assert.equal(await page.locator('.bt-cell-editor, .bt-cell-panel').count(), 0);

		// Selecting and copying: a plain drag selects text, Alt+drag selects a range and offers the copy entries.
		const a = await page.locator('tbody td').first().boundingBox();
		await page.mouse.move(a.x + 3, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(a.x + a.width - 3, a.y + a.height / 2, { steps: 5 }); await page.mouse.up();
		assert.equal(await page.evaluate(() => getSelection().toString()), 'Rent');
		await page.keyboard.press('Escape');
		const from = await page.locator('tbody td').nth(0).boundingBox(), to = await page.locator('tbody td').nth(4).boundingBox();
		await page.keyboard.down('Alt');
		await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await page.mouse.down();
		await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 }); await page.mouse.up();
		await page.keyboard.up('Alt');
		await page.waitForSelector('.bt-cell-panel');
		assert.ok(await page.locator('.bt-selected').count() >= 4, 'a range is selected');
		assert.match(await page.locator('.bt-cell-panel').innerText(), /Copy as Markdown/);
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
});

// The README's first example is what a stranger copies. It runs here as written, so the two cannot drift apart.
test('the page example in the README draws a table', async () => {
	const readme = readFileSync(join(here, 'README.md'), 'utf8');
	const html = /```html\n([\s\S]*?)```/.exec(readme)?.[1];
	assert.ok(html, 'the README has an html example');
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors = [];
		page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
		const dist = join(pkg(), 'dist');
		// The example names the files by their plain names; they are pointed at the installed package, and nothing else is added.
		const doc = html.replace('href="theme-defaults.css"', `href="file://${join(dist, 'theme-defaults.css')}"`).replace('href="rich-table.css"', `href="file://${join(dist, 'rich-table.css')}"`)
			.replace('src="embed.iife.js"', `src="file://${join(dist, 'embed.iife.js')}"`);
		const file = join(project, 'readme-example.html');
		writeFileSync(file, doc);
		await page.goto('file://' + file);
		await page.waitForSelector('.bt-table', { timeout: 5000 });
		assert.equal(await page.locator('tbody td').first().innerText(), 'Rent');
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
});

test('a locked block is not offered for editing: clicking a cell opens no editor and the page is told nothing', async () => {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		await page.setContent('<!doctype html><html lang="en"><body><div id="host"></div></body></html>');
		await page.addStyleTag({ path: join(pkg(), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(pkg(), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(pkg(), 'dist/embed.iife.js') });
		await page.evaluate(async block => {
			window.__written = [];
			document.getElementById('host').innerHTML = window.RichTable.placeholderHtml(block, 0);
			await window.RichTable.mountEmbeds(document, { edit: { onChange: text => { window.__written.push(text); } } });
		}, EDITABLE_BLOCK.replace('version: 2\n', 'version: 2\nlocked: true\n'));
		await page.locator('tbody tr').nth(0).locator('td').nth(0).hover();
		await page.waitForTimeout(700);
		await page.locator('tbody tr').nth(0).locator('td').nth(0).click();
		await page.waitForTimeout(600);
		await page.keyboard.type('x');
		await page.keyboard.press('Enter');
		await page.waitForTimeout(500);
		assert.equal(await page.locator('.bt-editing').count(), 0, 'no editor opened');
		assert.deepEqual(await page.evaluate(() => window.__written), [], 'the page was told nothing');
		assert.equal(await page.locator('tbody tr').nth(0).locator('td').nth(0).innerText(), 'Rent', 'the cell is as it was');
	} finally { await browser.close(); }
});

test('when the page cannot take a change, the table goes back to what the page holds, not what the user typed', async () => {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		await page.setContent('<!doctype html><html lang="en"><body><div id="host"></div></body></html>');
		await page.addStyleTag({ path: join(pkg(), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(pkg(), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(pkg(), 'dist/embed.iife.js') });
		await page.evaluate(async block => {
			window.__asked = 0;
			document.getElementById('host').innerHTML = window.RichTable.placeholderHtml(block, 0);
			await window.RichTable.mountEmbeds(document, { edit: { onChange: () => { window.__asked++; return Promise.reject(new Error('the note is read-only')); } } });
		}, EDITABLE_BLOCK);
		await page.locator('tbody tr').nth(0).locator('td').nth(0).hover();
		await page.waitForTimeout(700);
		await page.locator('tbody tr').nth(0).locator('td').nth(0).click();
		await page.waitForTimeout(500);
		await page.keyboard.press('Control+A');
		await page.keyboard.type('Changed');
		await page.keyboard.press('Enter');
		await page.waitForFunction(() => window.__asked > 0, null, { timeout: 5000 });
		await page.waitForTimeout(800);
		assert.equal(await page.locator('tbody tr').nth(0).locator('td').nth(0).innerText(), 'Rent', 'the cell shows what the page still holds');
		assert.equal(await page.locator('.bt-editing').count(), 0, 'no editor is left open on a value that was not kept');
	} finally { await browser.close(); }
});

test('in a workbook the change lands on the sheet that is open, and the other sheets are written as they were', async () => {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		await page.setContent('<!doctype html><html lang="en"><body><div id="host"></div></body></html>');
		await page.addStyleTag({ path: join(pkg(), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(pkg(), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(pkg(), 'dist/embed.iife.js') });
		await page.evaluate(async block => {
			window.__written = [];
			document.getElementById('host').innerHTML = window.RichTable.placeholderHtml(block, 0);
			await window.RichTable.mountEmbeds(document, { edit: { onChange: text => { window.__written.push(text); } } });
		}, BLOCK);
		await page.locator('.bt-sheet-tab-label').nth(1).click();
		await page.waitForFunction(() => document.querySelector('tbody td')?.textContent === 'other');
		await page.locator('tbody tr').nth(0).locator('td').nth(0).hover();
		await page.waitForTimeout(700);
		await page.locator('tbody tr').nth(0).locator('td').nth(0).click();
		await page.waitForTimeout(500);
		await page.keyboard.press('Control+A');
		await page.keyboard.type('second');
		await page.keyboard.press('Enter');
		await page.waitForFunction(() => window.__written.length > 0, null, { timeout: 5000 });
		const text = (await page.evaluate(() => window.__written))[0];
		assert.match(text, /other|second/, 'the second sheet was written');
		assert.match(text, /c_a: second/, 'the open sheet holds what was typed');
		assert.match(text, /2026-07-17/, 'the first sheet is as it was, its date still text');
		assert.equal((text.match(/id: s_[12]/g) ?? []).length, 2, 'both sheets are still there');
		assert.ok(!/version: 3/.test(text), 'a workbook is written as version 2, as the format says');
	} finally { await browser.close(); }
});
