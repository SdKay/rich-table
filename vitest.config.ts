import { defineConfig } from 'vitest/config';
import fs from 'node:fs';
import path from 'node:path';

// A `.yaml` file imported as a string (the starter templates), as esbuild does with `loader: { '.yaml': 'text' }`.
const yamlAsText = {
	name: 'yaml-as-text',
	load(id: string) {
		if (!id.endsWith('.yaml')) return undefined;
		return `export default ${JSON.stringify(fs.readFileSync(id, 'utf8'))};`;
	},
};

// Each package is tested on its own. The core package reads its own sources; the others read it as a user does, through
// its built entry, so each project installs the YAML reader in the copy of the format that project actually runs.
export default defineConfig({
	test: {
		globals: true,
		environment: 'node',
		projects: [
			{ plugins: [yamlAsText], test: { name: 'core', globals: true, environment: 'node', include: ['packages/core/test/**/*.test.ts'], setupFiles: ['./packages/core/test/setup.ts'] } },
			{
				plugins: [yamlAsText],
				// The render tests set a table up with what the format layer applies and writes (`testSupport`, which is not published), and
				// read the rest through the entry a user has. Both resolve to the sources, so one copy of the format and one YAML slot run.
				resolve: { alias: { '@sdkxyx/rich-table-core/internal': path.resolve('packages/core/src/testSupport.ts') } },
				test: { name: 'render', globals: true, environment: 'node', include: ['packages/render/test/**/*.test.ts'], setupFiles: ['./packages/render/test/setup.ts'] },
			},
			{
				plugins: [yamlAsText],
				// The editing tests read both packages from their sources, for the same reason.
				resolve: { alias: {
					'@sdkxyx/rich-table-core/internal': path.resolve('packages/core/src/testSupport.ts'),
					'@sdkxyx/rich-table-render/internal': path.resolve('packages/render/src/embed/internal.ts'),
				} },
				test: { name: 'editor', globals: true, environment: 'node', include: ['packages/editor/test/**/*.test.ts'], setupFiles: ['./packages/render/test/setup.ts'] },
			},
			{
				plugins: [yamlAsText],
				resolve: { alias: {
					'@sdkxyx/rich-table-core/internal': path.resolve('packages/core/src/testSupport.ts'),
					'@sdkxyx/rich-table-render/internal': path.resolve('packages/render/src/embed/internal.ts'),
				} },
				test: { name: 'xlsx', globals: true, environment: 'node', include: ['packages/xlsx/test/**/*.test.ts'], setupFiles: ['./packages/render/test/setup.ts'] },
			},
		],
	},
});
