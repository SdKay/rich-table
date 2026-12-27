// A table backed by an .xlsx file in a plain page, with the four packages built, packed and installed into an empty
// project: a host that keeps the file in memory shows it, and edits it.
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

const project = mkdtempSync(join(tmpdir(), 'rich-table-xlsx-'));
process.on('exit', () => rmSync(project, { recursive: true, force: true }));
const installed = name => join(project, 'node_modules/@sdkxyx', name);
const BLOCK = 'version: 2\nxlsxSource:\n  path: data.xlsx\ncolumns: []\nrows: []';

const HOST = `
	import { parse, stringify } from 'yaml';
	import { setYamlAdapter, spliceBlock } from '@sdkxyx/rich-table-core/internal';
	import { installDomExtensions, createDefaultHost, setLanguageSource, mountEmbeds, placeholderHtml } from '@sdkxyx/rich-table-render';
	import { BlockController, editable } from '@sdkxyx/rich-table-editor';
	import { xlsxSourceKind } from '@sdkxyx/rich-table-xlsx/source';
	import { xlsxLoader, exportModelToXlsx, readXlsxAsModel } from '@sdkxyx/rich-table-xlsx';
	setYamlAdapter({ parse: s => parse(s, { schema: 'core' }), stringify: v => stringify(v) });
	setLanguageSource(() => 'en');
	installDomExtensions();
	const el = document.getElementById('host');
	let data;
	const listeners = new Set();
	const files = {
		read: async () => data,
		write: async (file, bytes) => { data = bytes; for (const on of listeners) on.onChange(); },
		watch: (file, on) => { listeners.add(on); return () => listeners.delete(on); },
	};
	const lines = ['\`\`\`rich-table', ...${JSON.stringify(BLOCK)}.split('\\n'), '\`\`\`'];
	const note = { path: 'n.md', where: () => ({ lineStart: 0, lineEnd: lines.length - 1 }), replace: async (at, text) => { window.wrote = text; return 'written'; } };
	const make = async () => {
		const bytes = await exportModelToXlsx({ version: 2, columns: [{ id: 'c_1', name: 'Name' }], rows: [{ id: 'r_2', cells: { c_1: 'one' } }], merges: [], styles: [] }, 'S');
		data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
	};
	window.edit = async () => {
		await make();
		const ctl = new BlockController({
			note, cacheKey: 'n.md:0', sourcePath: 'n.md', source: lines.slice(1, -1).join('\\n'), container: () => el,
			host: createDefaultHost(), settings: { singleClickEdit: () => true }, sourceKinds: [xlsxSourceKind(files)],
		});
		await ctl.render();
	};
	window.show = async () => {
		await make();
		el.innerHTML = placeholderHtml(lines.slice(1, -1).join('\\n'));
		await mountEmbeds(document, { load: xlsxLoader(files), edit: editable({ onChange: () => {} }) });
	};
	// A table of the note, mounted the same way: what editing looks like where it is offered.
	window.showOwn = async () => {
		el.innerHTML = placeholderHtml('version: 2\\ncolumns:\\n  - { id: c_1, name: Name }\\nrows:\\n  - { id: r_2, cells: { c_1: one } }');
		await mountEmbeds(document, { load: xlsxLoader(files), edit: editable({ onChange: () => {} }) });
	};
	window.cell = async () => (await readXlsxAsModel(data)).rows[0].cells.c_1;
`;

test('the four packages build, pack and install into an empty project, and a host bundles', async () => {
	for (const name of ['core', 'render', 'editor', 'xlsx']) run(process.execPath, [join(here, '..', name, 'build.mjs')], root);
	const packed = ['core', 'render', 'editor', 'xlsx'].map(name => join(project, run('npm', ['pack', '--pack-destination', project, '--silent'], join(here, '..', name)).trim().split('\n').pop()));
	writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'consumer', version: '1.0.0', private: true, type: 'module' }));
	run('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--ignore-scripts', ...packed], project);
	symlinkSync(join(root, 'node_modules/yaml'), join(project, 'node_modules/yaml'), 'junction');
	writeFileSync(join(project, 'host.mjs'), HOST);
	await build({ entryPoints: [join(project, 'host.mjs')], outfile: join(project, 'host.bundle.js'), bundle: true, format: 'iife', platform: 'browser', absWorkingDir: project, logLevel: 'silent' });
});

async function onPage(use) {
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
		await use(page);
		assert.deepEqual(errors, []);
	} finally { await browser.close(); }
}

test('a cell edited by a user is written to the file and shown, and nothing is written to the note', async () => {
	await onPage(async page => {
		await page.evaluate(() => window.edit());
		await page.locator('tbody td', { hasText: 'one' }).click();
		const editor = page.locator('.bt-cell-editor');
		await editor.waitFor();
		await editor.fill('two');
		await editor.press('Enter');
		await page.waitForFunction(async () => (await window.cell()) === 'two' && document.querySelector('tbody td')?.textContent === 'two');
		assert.equal(await page.evaluate(() => window.wrote), undefined);
	});
});

test('a page that only shows tables draws the file, and does not let it be edited', async () => {
	await onPage(async page => {
		await page.evaluate(() => window.show());
		assert.equal(await page.locator('tbody td').first().innerText(), 'one');
		// Hovering shows the strips and moves the rows, so the pointer goes to the cell, waits, and then clicks.
		const offered = async () => {
			const cell = page.locator('tbody td').first();
			await cell.hover();
			await page.waitForTimeout(700);
			await cell.click();
			return page.locator('.bt-cell-editor').waitFor({ timeout: 1500 }).then(() => true, () => false);
		};
		assert.equal(await offered(), false, 'the rows of a file were offered for editing');
		await page.evaluate(() => { document.getElementById('host').innerHTML = ''; return window.showOwn(); });
		assert.equal(await offered(), true, 'the same steps open the editor on a table of the note, or the check above proves nothing');
	});
});

// The README's example is what a stranger copies. It runs here as written, so the two cannot drift apart.
test('the example in the README draws a table that can be edited', async () => {
	const readme = readFileSync(join(here, 'README.md'), 'utf8').replace(/\r\n/g, '\n');
	const code = /\n```js\n(import \{ parse, stringify \}[\s\S]*?)\n```\n/.exec(readme.slice(readme.indexOf('## Edit')))?.[1];
	assert.ok(code, 'the README has the example');
	writeFileSync(join(project, 'readme.mjs'), code);
	await build({ entryPoints: [join(project, 'readme.mjs')], outfile: join(project, 'readme.bundle.js'), bundle: true, format: 'esm', platform: 'browser', absWorkingDir: project, logLevel: 'silent' });
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors = [];
		page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
		page.on('console', m => { if (m.type() === 'error') errors.push(m.text().split('\n')[0]); });
		writeFileSync(join(project, 'make.mjs'), `
			import { writeFileSync } from 'node:fs';
			import { exportModelToXlsx } from '@sdkxyx/rich-table-xlsx';
			writeFileSync('data.xlsx', await exportModelToXlsx({ version: 2, columns: [{ id: 'c_1', name: 'Name' }], rows: [{ id: 'r_1', cells: { c_1: 'bread' } }], merges: [], styles: [] }, 'S'));
		`);
		await build({ entryPoints: [join(project, 'make.mjs')], outfile: join(project, 'make.bundle.mjs'), bundle: true, format: 'esm', platform: 'node', absWorkingDir: project, logLevel: 'silent' });
		run(process.execPath, ['make.bundle.mjs'], project);
		await page.route('http://example.test/data.xlsx', r => r.fulfill({ body: readFileSync(join(project, 'data.xlsx')) }));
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
