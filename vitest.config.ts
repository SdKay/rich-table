import { defineConfig } from 'vitest/config';
import fs from 'node:fs';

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
			{ plugins: [yamlAsText], test: { name: 'render', globals: true, environment: 'node', include: ['packages/render/test/**/*.test.ts'], setupFiles: ['./packages/render/test/setup.ts'] } },
		],
	},
});
