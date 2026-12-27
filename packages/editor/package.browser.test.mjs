// The editing package as a page gets it: the three packages built, packed, installed into an empty project, bundled with
// a host of a few lines, and driven in a real browser as a user would.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, symlinkSync, readFileSync } from 'node:fs';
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

const project = mkdtempSync(join(tmpdir(), 'rich-table-editor-'));
process.on('exit', () => rmSync(project, { recursive: true, force: true }));
const BLOCK = '---\nversion: 3\nactive_sheet: s_1\nsheets:\n  - id: s_1\n    name: One\n    columns:\n      - { id: c_a, name: A }\n    rows:\n      - { id: r_a, cells: { c_a: "2026-07-17" } }\n  - id: s_2\n    name: Two\n    columns:\n      - { id: c_a, name: A }\n    rows:\n      - { id: r_a, cells: { c_a: other } }\n---\n';
const installed = name => join(project, 'node_modules/@sdkxyx', name);

// A host: a note held in a variable, and a new controller each time it changes, as a note app draws a block again.
const HOST = `
	import { parse, stringify } from 'yaml';
	import { setYamlAdapter, spliceBlock } from '@sdkxyx/rich-table-core/internal';
	import { installDomExtensions, createDefaultHost, setLanguageSource } from '@sdkxyx/rich-table-render';
	import { BlockController, injectSaved, editable } from '@sdkxyx/rich-table-editor';
	import { mountEmbeds, placeholderHtml } from '@sdkxyx/rich-table-render';
	window.RT = { editable, mountEmbeds, placeholderHtml };
	setYamlAdapter({ parse: s => parse(s, { schema: 'core' }), stringify: v => stringify(v) });
	setLanguageSource(() => 'en');
	installDomExtensions();
	const el = document.getElementById('host');
	let lines = [], ctl = null;
	const close = () => lines.indexOf('\`\`\`', 1);
	const note = {
		path: 'n.md',
		where: () => ({ lineStart: 0, lineEnd: close() }),
		replace: async (at, text) => { lines = spliceBlock(lines.join('\\n'), at.lineStart, at.lineEnd, text).split('\\n'); draw(); return 'written'; },
	};
	const draw = () => {
		ctl?.dispose();
		el.empty();
		ctl = new BlockController({
			note, cacheKey: 'n.md:0', sourcePath: 'n.md', source: lines.slice(1, close()).join('\\n'),
			container: () => el, host: createDefaultHost(), settings: { singleClickEdit: () => true },
		});
		injectSaved(el, 'n.md:0');
		window.drawn = ctl.render();
	};
	window.open_ = async body => { lines = ['\`\`\`rich-table', ...body.split('\\n'), '\`\`\`', 'after']; draw(); await window.drawn; };
	window.note = () => lines.join('\\n');
`;

test('the three packages build, pack and install into an empty project, and a host bundles', async () => {
	for (const name of ['core', 'render', 'editor']) run(process.execPath, [join(here, '..', name, 'build.mjs')], root);
	const packed = ['core', 'render', 'editor'].map(name => join(project, run('npm', ['pack', '--pack-destination', project, '--silent'], join(here, '..', name)).trim().split('\n').pop()));
	writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'consumer', version: '1.0.0', private: true, type: 'module' }));
	run('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--ignore-scripts', ...packed], project);
	symlinkSync(join(root, 'node_modules/yaml'), join(project, 'node_modules/yaml'), 'junction');
	writeFileSync(join(project, 'host.mjs'), HOST);
	await build({ entryPoints: [join(project, 'host.mjs')], outfile: join(project, 'host.bundle.js'), bundle: true, format: 'iife', platform: 'browser', absWorkingDir: project, logLevel: 'silent' });
});

async function onPage(body, use) {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors = [];
		page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
		page.on('console', m => { if (m.type() === 'error') errors.push(m.text().split('\n')[0]); });
		await page.setContent('<!doctype html><body><div id="host"></div></body>');
		await page.addStyleTag({ path: join(installed('rich-table-render'), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(installed('rich-table-render'), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(project, 'host.bundle.js') });
		await page.evaluate(b => window.open_(b), body);
		await use(page);
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
}

test('a cell edited by a user is written to the note, and the table drawn again shows it', async () => {
	await onPage('version: 2\ncolumns:\n  - { id: c_a, name: A }\nrows:\n  - { id: r_1, cells: { c_a: one } }', async page => {
		await page.locator('tbody td', { hasText: 'one' }).click();
		const editor = page.locator('.bt-cell-editor');
		await editor.waitFor();
		await editor.fill('two');
		await editor.press('Enter');
		await page.waitForFunction(() => /c_a: two/.test(window.note()) && document.querySelector('tbody td')?.textContent === 'two');
		assert.match(await page.evaluate(() => window.note()), /^```rich-table\n[\s\S]*\n```\nafter$/, 'the rest of the note is as it was');
	});
});

test('an empty block offers the templates, and choosing one writes a table', async () => {
	await onPage('', async page => {
		await page.locator('.bt-template-btn', { hasText: /demo/i }).first().click();
		await page.waitForFunction(() => /columns:/.test(window.note()) && !!document.querySelector('table.bt-table'));
	});
});

test('a block whose rows the host cannot read is said to be elsewhere, and nothing offers to fill or replace it', async () => {
	await onPage('version: 2\nxlsxSource:\n  path: a.xlsx\ncolumns: []\nrows: []', async page => {
		assert.equal(await page.locator('.bt-block-banner, [class*=banner]').count() > 0, true);
		assert.equal(await page.locator('.bt-template-btn').count(), 0, 'filling it in would replace the pointer to the file');
		assert.equal(await page.locator('table.bt-table').count(), 0, 'it is not drawn as an empty table');
		assert.match(await page.evaluate(() => window.note()), /xlsxSource:/);
	});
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
		await page.addStyleTag({ path: join(installed('rich-table-render'), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(installed('rich-table-render'), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(project, 'host.bundle.js') });
		await page.evaluate(async block => {
			window.__written = [];
			document.getElementById('host').innerHTML = window.RT.placeholderHtml(block, 0);
			await window.RT.mountEmbeds(document, { edit: window.RT.editable({ onChange: (text, ctx) => { window.__written.push({ text, index: ctx.index }); } }) });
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

test('a locked block is not offered for editing: clicking a cell opens no editor and the page is told nothing', async () => {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		await page.setContent('<!doctype html><html lang="en"><body><div id="host"></div></body></html>');
		await page.addStyleTag({ path: join(installed('rich-table-render'), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(installed('rich-table-render'), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(project, 'host.bundle.js') });
		await page.evaluate(async block => {
			window.__written = [];
			document.getElementById('host').innerHTML = window.RT.placeholderHtml(block, 0);
			await window.RT.mountEmbeds(document, { edit: window.RT.editable({ onChange: text => { window.__written.push(text); } }) });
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
		await page.addStyleTag({ path: join(installed('rich-table-render'), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(installed('rich-table-render'), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(project, 'host.bundle.js') });
		await page.evaluate(async block => {
			window.__asked = 0;
			document.getElementById('host').innerHTML = window.RT.placeholderHtml(block, 0);
			await window.RT.mountEmbeds(document, { edit: window.RT.editable({ onChange: () => { window.__asked++; return Promise.reject(new Error('the note is read-only')); } }) });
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
		await page.addStyleTag({ path: join(installed('rich-table-render'), 'dist/theme-defaults.css') });
		await page.addStyleTag({ path: join(installed('rich-table-render'), 'dist/rich-table.css') });
		await page.addScriptTag({ path: join(project, 'host.bundle.js') });
		await page.evaluate(async block => {
			window.__written = [];
			document.getElementById('host').innerHTML = window.RT.placeholderHtml(block, 0);
			await window.RT.mountEmbeds(document, { edit: window.RT.editable({ onChange: text => { window.__written.push(text); } }) });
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
		await page.waitForFunction(() => window.__written.some(t => t.includes('c_a: second')), null, { timeout: 5000 });
		const text = (await page.evaluate(() => window.__written)).at(-1);
		assert.match(text, /other|second/, 'the second sheet was written');
		assert.match(text, /c_a: second/, 'the open sheet holds what was typed');
		assert.match(text, /2026-07-17/, 'the first sheet is as it was, its date still text');
		assert.equal((text.match(/id: s_[12]/g) ?? []).length, 2, 'both sheets are still there');
		assert.ok(!/version: 3/.test(text), 'a workbook is written as version 2, as the format says');
	} finally { await browser.close(); }
});

// The README's example is what a stranger copies. It runs here as written, so the two cannot drift apart.
test('the example in the README draws a table that can be edited', async () => {
	const readme = readFileSync(join(here, 'README.md'), 'utf8').replace(/\r\n/g, '\n');
	const code = /\n```js\n(import \{ parse, stringify \}[\s\S]*?)\n```\n/.exec(readme.slice(readme.indexOf('## Use')))?.[1];
	assert.ok(code, 'the README has the example');
	writeFileSync(join(project, 'readme.mjs'), code);
	await build({ entryPoints: [join(project, 'readme.mjs')], outfile: join(project, 'readme.bundle.js'), bundle: true, format: 'esm', platform: 'browser', absWorkingDir: project, logLevel: 'silent' });
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors = [];
		page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
		page.on('console', m => { if (m.type() === 'error') errors.push(m.text().split('\n')[0]); });
		await page.route('http://example.test/', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><body><div id="table"></div></body></html>' }));
		await page.goto('http://example.test/');
		for (const css of ['theme-defaults.css', 'rich-table.css']) await page.addStyleTag({ path: join(installed('rich-table-render'), 'dist', css) });
		await page.addScriptTag({ path: join(project, 'readme.bundle.js'), type: 'module' });
		const cell = page.locator('tbody td', { hasText: 'bread' });
		await cell.hover();
		await page.waitForTimeout(700);
		await cell.click();
		const editor = page.locator('.bt-cell-editor');
		await editor.waitFor();
		await editor.fill('changed');
		await editor.press('Enter');
		await page.locator('tbody td', { hasText: 'changed' }).waitFor();
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
});
