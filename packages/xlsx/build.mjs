// Builds @sdkxyx/rich-table-xlsx. It names the other packages, so build core, render and editor first.
// `node packages/xlsx/build.mjs`.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const src = join(here, 'src');
const dist = join(here, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

// The other packages stay named (their module state must be one copy), and so does the spreadsheet library. The editing
// package is named for its types only: the main entry runs without it.
const result = await build({
	entryPoints: { xlsx: join(src, 'index.ts'), source: join(src, 'source.ts') },
	bundle: true, format: 'esm', splitting: true, outdir: dist, platform: 'browser', target: 'chrome120', logLevel: 'silent',
	external: ['@sdkxyx/rich-table-core', '@sdkxyx/rich-table-render', '@office-kit/xlsx'],
});
if (result.warnings.length) throw new Error(result.warnings.map(w => w.text).join('; '));

execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', join(here, 'tsconfig.json')], { stdio: 'inherit' });
function addExtensions(dir) {
	for (const name of readdirSync(dir)) {
		const file = join(dir, name);
		if (statSync(file).isDirectory()) { addExtensions(file); continue; }
		if (!name.endsWith('.d.ts')) continue;
		const text = readFileSync(file, 'utf8');
		const fixed = text.replace(/(from\s+['"])(\.{1,2}\/[^'"]+?)(['"])/g, (whole, a, path, c) => (/\.[a-z]+$/.test(path) ? whole : `${a}${path}${existsSync(join(dirname(file), path, 'index.d.ts')) ? '/index' : ''}.js${c}`));
		if (fixed !== text) writeFileSync(file, fixed);
	}
}
addExtensions(join(dist, 'types'));
// The compiler's root is the packages' folder, for the one file of globals it reads from the drawing package.
writeFileSync(join(dist, 'index.d.ts'), "export * from './types/xlsx/src/index.js';\n");
writeFileSync(join(dist, 'source.d.ts'), "export * from './types/xlsx/src/source.js';\n");
console.log('built @sdkxyx/rich-table-xlsx');
