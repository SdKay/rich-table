import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

/**
 * The format layer is what reads and writes a block; it draws nothing and knows no setting. This follows every import of
 * `packages/core/src/core.ts`, types included, and names the files it may reach. A file that is not on the list is a layer pulled
 * into the format, which every package that carries the format would then carry too.
 */
const FORMAT = new Set([
	'blockNote', 'blockSplice', 'cellValue', 'core', 'extra', 'formula', 'idGen', 'model', 'opCheck', 'operations',
	'parser', 'serializer', 'styleTarget', 'tableVersion', 'workbookOperations', 'yamlAdapter',
	'tasks/taskFields',
].map(n => `packages/core/src/${n}.ts`));

const IMPORT = /(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/g;

function closure(entry: string): string[] {
	const seen = new Set<string>();
	const todo = [entry];
	while (todo.length) {
		const file = todo.pop()!;
		if (seen.has(file)) continue;
		seen.add(file);
		const text = readFileSync(file, 'utf8');
		for (const m of text.matchAll(IMPORT)) {
			const base = resolve(dirname(file), m[1]!);
			const next = [`${base}.ts`, `${base}/index.ts`].find(existsSync);
			if (next) todo.push(relative(process.cwd(), next).replace(/\\/g, '/'));
		}
	}
	return [...seen].sort();
}

describe('the format layer', () => {
	it.each(['packages/core/src/core.ts', 'packages/core/src/coreInternal.ts'])('%s reaches only format files, so no toolbar, setting or drawing rides along with it', entry => {
		expect(closure(entry).filter(f => !FORMAT.has(f) && f !== 'packages/core/src/coreInternal.ts')).toEqual([]);
	});

	it('the list names files that exist, so it cannot go stale', () => {
		for (const f of FORMAT) expect(existsSync(f), f).toBe(true);
	});
});
