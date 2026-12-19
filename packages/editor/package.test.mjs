// The editing package's declarations as a TypeScript host gets them: packed with the two packages it needs and
// installed into an empty project. What it does in a page is in package.browser.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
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

const project = mkdtempSync(join(tmpdir(), 'rich-table-editor-types-'));
process.on('exit', () => rmSync(project, { recursive: true, force: true }));

test('a TypeScript host gets real types under NodeNext, and a wrong one is an error', () => {
	for (const name of ['core', 'render', 'editor']) run(process.execPath, [join(here, '..', name, 'build.mjs')], root);
	const packed = ['core', 'render', 'editor'].map(name => join(project, run('npm', ['pack', '--pack-destination', project, '--silent'], join(here, '..', name)).trim().split('\n').pop()));
	writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'consumer', version: '1.0.0', private: true, type: 'module' }));
	run('npm', ['install', '--no-save', '--no-audit', '--no-fund', '--ignore-scripts', ...packed], project);
	symlinkSync(join(root, 'node_modules/typescript'), join(project, 'node_modules/typescript'), 'junction');
	writeFileSync(join(project, 'host.ts'), `
		import { BlockController, type BlockControllerOptions, type BlockSettings } from '@sdkxyx/rich-table-editor';
		import type { SourceKind } from '@sdkxyx/rich-table-editor/internal';
		export const make = (deps: BlockControllerOptions, settings: BlockSettings, kinds: SourceKind[]) => new BlockController({ ...deps, settings, sourceKinds: kinds });
	`);
	writeFileSync(join(project, 'wrong.ts'), `
		import { BlockController } from '@sdkxyx/rich-table-editor';
		export const wrong = new BlockController({ note: 'not a note' });
	`);
	const config = files => JSON.stringify({ compilerOptions: { module: 'NodeNext', moduleResolution: 'NodeNext', target: 'ES2022', strict: true, noEmit: true, skipLibCheck: false, lib: ['ES2022', 'DOM'], types: [] }, files });
	writeFileSync(join(project, 'tsconfig.host.json'), config(['host.ts']));
	writeFileSync(join(project, 'tsconfig.wrong.json'), config(['wrong.ts']));
	const tsc = file => run(process.execPath, [join(project, 'node_modules/typescript/bin/tsc'), '-p', file], project);
	try { tsc('tsconfig.host.json'); } catch (e) { assert.fail(String(e.stdout)); }
	assert.throws(() => tsc('tsconfig.wrong.json'), e => /TS2322|TS2740/.test(String(e.stdout)), 'refused for what it is, not for a missing module');
});
