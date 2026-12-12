// Builds @sdkxyx/rich-table-core from its own sources. Run from anywhere: `node packages/core/build.mjs`.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
// The entries by the name of what they are built to: the package's `exports` name `index`, `yaml` and `internal`.
const ENTRIES = { index: 'core', yaml: 'yaml', internal: 'coreInternal' };
const entry = name => join(here, 'src', `${ENTRIES[name]}.ts`);
const dist = join(here, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const shared = {
	bundle: true,
	platform: 'neutral',
	target: 'es2021',
	logLevel: 'warning',
	// `yaml` is the caller's to install; the main entry needs none, so it is only ever imported by ./yaml. The package
	// itself is external too, so ./yaml reaches the one copy of the core the caller imports, not a second bundled one.
	external: ['yaml', '@sdkxyx/rich-table-core'],
};

// The module build splits what its entries share, so `./internal` and the main entry read the one YAML slot; two copies
// would be two slots, and a page that installed its reader in one would find the other empty.
await build({
	...shared,
	entryPoints: Object.fromEntries(Object.keys(ENTRIES).map(name => [name, entry(name)])),
	format: 'esm',
	splitting: true,
	outdir: dist,
	chunkNames: 'chunks/[name]-[hash]',
});
// A script that loads the package with `require` is not the drawing package, so it gets the two entries it can use.
for (const name of ['index', 'yaml']) {
	await build({ ...shared, entryPoints: [entry(name)], format: 'cjs', outfile: join(dist, `${name}.cjs`) });
}

execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', join(here, 'tsconfig.json')], { stdio: 'inherit' });
// A consumer that resolves modules the way current Node does (`NodeNext`) needs the extension on every relative import
// in a declaration file; tsc writes none.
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
writeFileSync(join(dist, 'index.d.ts'), "export * from './types/core.js';\n");
writeFileSync(join(dist, 'yaml.d.ts'), 'export {};\n');
writeFileSync(join(dist, 'internal.d.ts'), "export * from './types/coreInternal.js';\n");
