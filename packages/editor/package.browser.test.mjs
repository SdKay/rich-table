// The editing package as a page gets it: the three packages built, packed, installed into an empty project, bundled with
// a host of a few lines, and driven in a real browser as a user would.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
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
const installed = name => join(project, 'node_modules/@sdkxyx', name);

// A host: a note held in a variable, and a new controller each time it changes, as a note app draws a block again.
const HOST = `
	import { parse, stringify } from 'yaml';
	import { setYamlAdapter, spliceBlock } from '@sdkxyx/rich-table-core/internal';
	import { installDomExtensions, createDefaultHost, setLanguageSource } from '@sdkxyx/rich-table-render';
	import { BlockController, injectSaved } from '@sdkxyx/rich-table-editor';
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
