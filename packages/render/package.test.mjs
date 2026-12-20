// What a user of @sdkxyx/rich-table-render gets, checked the way they get it: the package is built, packed and installed into an
// empty project that has no Obsidian. What needs a browser is in package.browser.test.mjs. `npm run test:package`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
// Windows has no `npm` that can be spawned without a shell: run npm's own script, which `npm run` names.
const run = (cmd, args, cwd) => {
	const [file, argv] = cmd === 'npm' && process.env.npm_execpath ? [process.execPath, [process.env.npm_execpath, ...args]] : [cmd, args];
	return execFileSync(file, argv, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
};

const BLOCK = '---\nversion: 3\nactive_sheet: s_1\nsheets:\n  - id: s_1\n    name: One\n    columns:\n      - { id: c_a, name: A }\n    rows:\n      - { id: r_a, cells: { c_a: "2026-07-17" } }\n  - id: s_2\n    name: Two\n    columns:\n      - { id: c_a, name: A }\n    rows:\n      - { id: r_a, cells: { c_a: other } }\n---\n';

const BLOCK_YAML = '---\nversion: 2\ncolumns:\n  - { id: c_a, name: 名称 }\nrows: []\n---\n';

const project = mkdtempSync(join(tmpdir(), 'rich-table-render-'));
process.on('exit', () => rmSync(project, { recursive: true, force: true }));
const pkg = () => join(project, 'node_modules/@sdkxyx/rich-table-render');

test('the package builds, packs and installs into an empty project', () => {
	run(process.execPath, [join(here, '../core/build.mjs')], root);
	run(process.execPath, [join(here, 'build.mjs')], root);
	// The drawing package names the format package, so a page installs both, as it will from the registry.
	const corePacked = run('npm', ['pack', '--pack-destination', project, '--silent'], join(here, '../core')).trim().split('\n').pop();
	const packed = run('npm', ['pack', '--pack-destination', project, '--silent'], here).trim().split('\n').pop();
	writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'consumer', version: '1.0.0', private: true, type: 'module' }));
	run('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--ignore-scripts', join(project, corePacked), join(project, packed)], project);
	for (const file of ['dist/embed.js', 'dist/embed.iife.js', 'dist/rich-table.css', 'dist/theme-defaults.css', 'dist/index.d.ts']) assert.ok(existsSync(join(pkg(), file)), file);
});

// The handoffs between one drawing and the next are module-level: two copies of one would each hold half of them.
test('the module build and its internal entry share their modules: no source is bundled twice', () => {
	const dist = join(pkg(), 'dist');
	const seen = new Map();
	const scripts = readdirSync(dist).filter(f => f === 'embed.js' || f === 'internal.js' || /^chunk-.*\.js$/.test(f));
	for (const file of scripts) {
		for (const [, source] of readFileSync(join(dist, file), 'utf8').matchAll(/^\/\/ (\S*src\/\S+\.ts)\r?$/gm)) {
			assert.ok((seen.get(source) ?? file) === file, `${source} is in both ${seen.get(source)} and ${file}`);
			seen.set(source, file);
		}
	}
	assert.ok([...seen.keys()].some(s => s.endsWith('src/renderEditHandoff.ts')), 'the sources are named in the build, or this proves nothing');
});

test('nothing Obsidian is installed with it, or named by it', () => {
	assert.ok(!existsSync(join(project, 'node_modules/obsidian')));
	for (const file of ['dist/embed.js', 'dist/embed.iife.js']) {
		const text = readFileSync(join(pkg(), file), 'utf8');
		assert.ok(!/from\s*["']obsidian["']|require\(["']obsidian["']\)/.test(text), file);
		assert.ok(!/@codemirror/.test(text), `${file} carries an editor library`);
	}
});

test('the declarations name no Obsidian type, and take the format from the core package instead of carrying a copy', () => {
	const dir = join(pkg(), 'dist/types');
	const files = readdirSync(dir, { recursive: true }).map(String).filter(f => f.endsWith('.d.ts'));
	for (const file of files) assert.ok(!/from\s*["']obsidian["']/.test(readFileSync(join(dir, file), 'utf8')), file);
	for (const copy of ['model', 'operations', 'parser', 'serializer', 'styleTarget', 'cellValue', 'formula', 'yamlAdapter']) assert.ok(!files.includes(`${copy}.d.ts`), `${copy}.d.ts is the format layer's, not this package's`);
	const named = files.filter(f => /@sdkxyx\/rich-table-core\/internal/.test(readFileSync(join(dir, f), 'utf8')));
	assert.ok(named.length > 5, 'the declarations that use the format point at the core package');
	assert.ok(!files.some(f => f.startsWith('tasks/')), 'no leftover directory of the format layer');
});

// The module build is the one a host bundles next to the core package. If it carried the format layer too, a page that
// used both would run two copies of it and two YAML slots, and the YAML reader installed in one would not be seen by the other.
test('the module build names the format layer of the core package and carries none of it', () => {
	const text = readFileSync(join(pkg(), 'dist/embed.js'), 'utf8');
	assert.ok(/from\s*"@sdkxyx\/rich-table-core\/internal"/.test(text), 'it reads the format from the core package');
	for (const only of ['function parseSource', 'function evaluateFormula', 'function applyStructuralOpV2', 'function serializeTable']) {
		assert.ok(!text.includes(only), `${only} is the format layer's, not this package's`);
	}
});

test('a build step in Node, which has no DOM, can write placeholders: the subpath is a few lines and needs nothing', () => {
	writeFileSync(join(project, 'node-side.mjs'), `
		import { placeholderHtml, decodeSource } from '@sdkxyx/rich-table-render/placeholder';
		const html = placeholderHtml('中文 \`\`\`x\`\`\`', 2);
		console.log(JSON.stringify({ window: typeof window, document: typeof document, back: decodeSource(/source="([^"]*)"/.exec(html)[1]) }));
	`);
	const out = JSON.parse(run(process.execPath, ['node-side.mjs'], project));
	assert.deepEqual(out, { window: 'undefined', document: 'undefined', back: '中文 ```x```' });
	assert.ok(readFileSync(join(pkg(), 'dist/placeholder.js'), 'utf8').length < 4000, 'it carries none of the renderer');
});

test('a build step that loads plugins as CommonJS (Hexo does) can require the placeholder and the asset paths', () => {
	writeFileSync(join(project, 'cjs-side.cjs'), `
		const { placeholderHtml, decodeSource } = require('@sdkxyx/rich-table-render/placeholder');
		const assets = require('@sdkxyx/rich-table-render/assets');
		const fs = require('node:fs');
		const html = placeholderHtml('中文 \`\`\`x\`\`\`', 1);
		console.log(JSON.stringify({ back: decodeSource(/source="([^"]*)"/.exec(html)[1]), assets: Object.fromEntries(Object.entries(assets).map(([k, f]) => [k, fs.existsSync(f)])) }));
	`);
	const out = JSON.parse(run(process.execPath, ['cjs-side.cjs'], project));
	assert.equal(out.back, '中文 ```x```');
	assert.deepEqual(out.assets, { css: true, themeDefaults: true, script: true }, 'every path names a file that is in the package');
});

test('a build step that is an ES module can import the asset paths', () => {
	writeFileSync(join(project, 'esm-assets.mjs'), `
		import assets from '@sdkxyx/rich-table-render/assets';
		import { existsSync } from 'node:fs';
		console.log(JSON.stringify(Object.values(assets).map(f => existsSync(f))));
	`);
	assert.equal(run(process.execPath, ['esm-assets.mjs'], project).trim(), '[true,true,true]');
});

test('the module build can be imported where there is no DOM, so a host that bundles for the server does not fail on load', () => {
	writeFileSync(join(project, 'import-only.mjs'), `await import('@sdkxyx/rich-table-render'); console.log('ok');`);
	assert.equal(run(process.execPath, ['import-only.mjs'], project).trim(), 'ok');
});

// The markdown-it rule every Markdown-pipeline host (VS Code's preview, Joplin's viewer) installs, run against the real
// markdown-it in the installed project: a ```rich-table fence becomes a placeholder, every other fence is left alone.
test('richTableFence makes placeholders from a markdown-it engine and leaves every other fence to its own rule', () => {
	// Installed with the package: `--no-save` alone would prune what the project does not declare.
	const tarball = join(project, readdirSync(project).find(f => /^sdkxyx-rich-table-render-.*\.tgz$/.test(f)));
	run('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--ignore-scripts', join(project, readdirSync(project).find(f => /^sdkxyx-rich-table-core-.*\.tgz$/.test(f))), tarball, 'markdown-it@14'], project);
	writeFileSync(join(project, 'fence.mjs'), `
		import MarkdownIt from 'markdown-it';
		import { richTableFence, decodeSource } from '@sdkxyx/rich-table-render/placeholder';
		const BLOCK = '---\\nversion: 2\\ncolumns:\\n  - { id: c_a, name: 名称 }\\nrows: []\\n---\\n';
		const fenced = (body, mark = '\`\`\`') => mark + 'rich-table\\n' + body + mark + '\\n';
		const sources = html => [...html.matchAll(/data-rich-table-source="([^"]+)"/g)].map(m => decodeSource(m[1]));
		const indices = html => [...html.matchAll(/data-rich-table-index="(\\d+)"/g)].map(m => Number(m[1]));
		const engine = (setup) => { const md = new MarkdownIt(); (setup ?? richTableFence)(md); return md; };
		const out = {};

		let md = engine();
		let html = md.render('before\\n\\n' + fenced(BLOCK) + '\\ntext\\n\\n' + fenced(BLOCK + 'extra: 1\\n'));
		out.sources = sources(html); out.indices = indices(html); out.noPre = !html.includes('<pre>');
		md.render(fenced(BLOCK) + fenced(BLOCK));
		out.restart = indices(md.render(fenced(BLOCK)));

		const text = '\`\`\`js\\nlet a = 1 < 2;\\n\`\`\`\\n\\n~~~\\nplain\\n~~~\\n\\n\`\`\`rich-tables\\nnot ours\\n\`\`\`\\n';
		out.others = engine().render(text) === new MarkdownIt().render(text) && !engine().render(text).includes('data-rich-table-source');

		out.tilde = sources(engine().render(fenced(BLOCK, '~~~')));
		out.inList = sources(engine().render('- item\\n\\n  ' + fenced(BLOCK).split('\\n').join('\\n  ')));
		out.attrs = sources(engine().render('\`\`\`rich-table {a=1}\\n' + BLOCK + '\`\`\`\\n'));
		const inner = BLOCK + '# note\\n\`\`\`js\\nx\\n\`\`\`\\n';
		out.nested = sources(engine().render(fenced(inner, '\`\`\`\`')));

		const calls = [];
		const wrapped = engine(m => richTableFence(m, { wrap: (placeholder, source, index) => { calls.push([source, index]); return '<section>' + placeholder + '</section>'; } }));
		const wrappedHtml = wrapped.render(fenced(BLOCK) + fenced('x: 1\\n'));
		out.wrapped = { sections: (wrappedHtml.match(/<section>/g) ?? []).length, calls };

		const bare = new MarkdownIt(); delete bare.renderer.rules.fence; richTableFence(bare);
		out.noFallback = { rendered: bare.render('\`\`\`js\\nx\\n\`\`\`\\n').length > 0, notOurs: !bare.render('\`\`\`js\\nx\\n\`\`\`\\n').includes('data-rich-table-source'), ours: sources(bare.render(fenced(BLOCK))) };
		console.log(JSON.stringify(out));
	`);
	const out = JSON.parse(run(process.execPath, ['fence.mjs'], project));
	assert.deepEqual(out.sources, [BLOCK_YAML, BLOCK_YAML + 'extra: 1\n']);
	assert.deepEqual(out.indices, [0, 1]);
	assert.equal(out.noPre, true);
	assert.deepEqual(out.restart, [0], 'each document numbers its blocks from 0');
	assert.equal(out.others, true, 'another fence is drawn exactly as the engine draws it without us');
	assert.deepEqual(out.tilde, [BLOCK_YAML]);
	assert.deepEqual(out.inList, [BLOCK_YAML]);
	assert.deepEqual(out.attrs, [BLOCK_YAML]);
	assert.deepEqual(out.nested, [BLOCK_YAML + '# note\n```js\nx\n```\n'], 'a code fence inside the block does not end it');
	assert.deepEqual(out.wrapped, { sections: 2, calls: [[BLOCK_YAML, 0], ['x: 1\n', 1]] });
	assert.deepEqual(out.noFallback, { rendered: true, notOurs: true, ours: [BLOCK_YAML] }, 'an engine with no fence rule of its own still draws other fences without failing');
});

// A host passes the engine it has, typed as its own package types it. The rule's parameter has to accept that type as it
// is: a stricter shape of its own would refuse the real one, and only a type check can say so.
test('richTableFence accepts markdown-it as @types/markdown-it types it', () => {
	const tarball = join(project, readdirSync(project).find(f => /^sdkxyx-rich-table-render-.*\.tgz$/.test(f)));
	run('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--ignore-scripts', join(project, readdirSync(project).find(f => /^sdkxyx-rich-table-core-.*\.tgz$/.test(f))), tarball, 'markdown-it@14', '@types/markdown-it@14', 'typescript@5'], project);
	writeFileSync(join(project, 'types.ts'), `
		import MarkdownIt from 'markdown-it';
		import { richTableFence } from '@sdkxyx/rich-table-render/placeholder';
		const md = new MarkdownIt();
		richTableFence(md);
		richTableFence(md, { wrap: (placeholder, source, index) => placeholder + source.length + index });
		export function extend(engine: MarkdownIt): MarkdownIt { richTableFence(engine); return engine; }
		const loose: any = md;
		richTableFence(loose);
	`);
	writeFileSync(join(project, 'tsconfig.json'), JSON.stringify({ compilerOptions: { module: 'NodeNext', moduleResolution: 'NodeNext', target: 'ES2022', strict: true, noEmit: true, skipLibCheck: false, types: [] }, files: ['types.ts'] }));
	run(process.execPath, [join(project, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'], project);
});

// A host author names the contract by its types. Only a type check says that the names are there and that a partial host,
// one that gives only what a read-only page asks for, is accepted, and a wrong one is refused.
test('a host author can name Host, Scope and BlockNote from the package and write a Host against them', () => {
	run('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--ignore-scripts', join(project, readdirSync(project).find(f => /^sdkxyx-rich-table-core-.*\.tgz$/.test(f))), join(project, readdirSync(project).find(f => /^sdkxyx-rich-table-render-.*\.tgz$/.test(f))), 'typescript@5'], project);
	writeFileSync(join(project, 'host-types.ts'), `
		import type { Host, Scope, HostMenu, BlockNote, BlockLines } from '@sdkxyx/rich-table-render/host';
		import { createDefaultHost } from '@sdkxyx/rich-table-render';
		const host: Host = createDefaultHost();
		const scope: Pick<Scope, 'registerDomEvent'> = null as unknown as Scope;
		const menu: HostMenu = host.menu();
		const note: BlockNote = null as unknown as BlockNote;
		const where: BlockLines | null = note.where();
		export { host, scope, menu, where };
	`);
	writeFileSync(join(project, 'host-wrong.ts'), `
		import type { Host } from '@sdkxyx/rich-table-render/host';
		export const wrong: Host = { menu: 'not a function' };
	`);
	const config = files => JSON.stringify({ compilerOptions: { module: 'NodeNext', moduleResolution: 'NodeNext', target: 'ES2022', strict: true, noEmit: true, skipLibCheck: false, lib: ['ES2022', 'DOM'], types: [] }, files });
	writeFileSync(join(project, 'tsconfig.host.json'), config(['host-types.ts']));
	run(process.execPath, [join(project, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.host.json'], project);
	writeFileSync(join(project, 'tsconfig.wrong.json'), config(['host-wrong.ts']));
	assert.throws(() => run(process.execPath, [join(project, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.wrong.json'], project), e => /TS2322/.test(String(e.stdout)), 'a Host that is not one is refused for what it is, not for a missing module');
});

test('the subpath that only names types loads no code, and the one that checks a host is present', () => {
	assert.equal(readFileSync(join(pkg(), 'dist/host.js'), 'utf8').trim(), 'export {};');
	assert.ok(existsSync(join(pkg(), 'dist/host-check.js')));
	assert.ok(!/obsidian/.test(readFileSync(join(pkg(), 'dist/host-check.js'), 'utf8')));
});

// A host that only loads the script build, or writes placeholders in a build step, installs this package alone. The core
// package is the module build's, so installing the one must not drag in the other.
test('installed alone, the package brings no core package and the script and the placeholder still work', () => {
	const alone = mkdtempSync(join(tmpdir(), 'rich-table-render-alone-'));
	try {
		writeFileSync(join(alone, 'package.json'), JSON.stringify({ name: 'consumer', version: '1.0.0', private: true, type: 'module' }));
		run('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', join(project, readdirSync(project).find(f => /^sdkxyx-rich-table-render-.*\.tgz$/.test(f)))], alone);
		assert.ok(!existsSync(join(alone, 'node_modules/@sdkxyx/rich-table-core')), 'the optional peer is not installed on its own');
		writeFileSync(join(alone, 'use.mjs'), `
			import { placeholderHtml } from '@sdkxyx/rich-table-render/placeholder';
			import assets from '@sdkxyx/rich-table-render/assets';
			import { existsSync } from 'node:fs';
			console.log(JSON.stringify({ html: placeholderHtml('x').length > 0, script: existsSync(assets.script) }));
		`);
		assert.deepEqual(JSON.parse(run(process.execPath, ['use.mjs'], alone)), { html: true, script: true });
	} finally { rmSync(alone, { recursive: true, force: true }); }
});

// What is published cannot be changed, and the page on npm is all a reader has: no repository to look in, no neighbouring
// folder to follow a link to, no scripts to run. A README that sends them there is wrong for good.
test('the READMEs send a reader only where a reader of the npm page can go', () => {
	for (const name of ['core', 'render', 'editor', 'xlsx']) {
		const readme = readFileSync(join(here, '..', name, 'README.md'), 'utf8');
		const prose = readme.replace(/```[\s\S]*?```/g, '');
		assert.ok(!/\]\(\.{1,2}\//.test(prose), `${name}: a relative link is dead on npm`);
		assert.ok(!/\]\((?!https?:|#)[^)]*\)/.test(prose), `${name}: a link that is neither absolute nor an anchor`);
		assert.ok(!/node packages\/|npm run (test|build)/.test(readme), `${name}: a command that exists only in the repository`);
	}
});

test('every file the package.json promises is in the package, and the build that made them is the one a publish runs', () => {
	for (const name of ['core', 'render', 'editor', 'xlsx']) {
		const dir = join(here, '..', name);
		const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
		assert.equal(pkg.scripts?.prepublishOnly, 'node build.mjs', `${name}: a publish builds first, so a failed build stops it`);
		assert.ok(existsSync(join(dir, 'LICENSE')), `${name}: the licence text ships with the package`);
		assert.ok(pkg.keywords?.length > 0, `${name}: keywords`);
	}
});
