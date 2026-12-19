import { describe, it, expect } from 'vitest';
import { SourceHolder } from '../src/sourceHolder';
import type { BlockSource, SourceHost, SourceKind } from '../src/blockSource';
import type { TableModelV2 } from '@sdkxyx/rich-table-core/internal';

const model = (fields: Record<string, unknown> = {}): TableModelV2 => ({ version: 2, columns: [], rows: [], merges: [], styles: [], ...fields }) as unknown as TableModelV2;

function kind(name: string, matches: (m: TableModelV2) => boolean, log: string[]): SourceKind {
	return {
		matches,
		create: () => {
			log.push(`create ${name}`);
			return { dispose: () => { log.push(`dispose ${name}`); } } as unknown as BlockSource;
		},
	};
}

const host = {} as SourceHost;

describe('SourceHolder', () => {
	it('has no source for a block that is none of the kinds, or for no block', () => {
		const log: string[] = [];
		const holder = new SourceHolder([kind('a', m => 'a' in m, log)], host);
		expect(holder.forModel(model())).toBeNull();
		expect(holder.forModel(null)).toBeNull();
		expect(holder.current).toBeNull();
		expect(log).toEqual([]);
	});

	it('makes the source of the kind a block is, and gives that same one on the next draw', () => {
		const log: string[] = [];
		const holder = new SourceHolder([kind('a', m => 'a' in m, log)], host);
		const first = holder.forModel(model({ a: 1 }));
		expect(first).not.toBeNull();
		expect(holder.forModel(model({ a: 2 }))).toBe(first);
		expect(holder.current).toBe(first);
		expect(log).toEqual(['create a']);
	});

	it('lets go of the source it holds before making that of another kind', () => {
		const log: string[] = [];
		const holder = new SourceHolder([kind('a', m => 'a' in m, log), kind('b', m => 'b' in m, log)], host);
		holder.forModel(model({ a: 1 }));
		holder.forModel(model({ b: 1 }));
		expect(log).toEqual(['create a', 'dispose a', 'create b']);
	});

	it('lets go of the source when a block stops being of any kind', () => {
		const log: string[] = [];
		const holder = new SourceHolder([kind('a', m => 'a' in m, log)], host);
		holder.forModel(model({ a: 1 }));
		expect(holder.forModel(model())).toBeNull();
		expect(holder.current).toBeNull();
		expect(log).toEqual(['create a', 'dispose a']);
	});

	it('lets go of the source when there is no block to draw, as when it has been emptied', () => {
		const log: string[] = [];
		const holder = new SourceHolder([kind('a', m => 'a' in m, log)], host);
		holder.forModel(model({ a: 1 }));
		expect(holder.forModel(null)).toBeNull();
		expect(holder.current).toBeNull();
		expect(log).toEqual(['create a', 'dispose a']);
	});

	it('matches kinds in the order given: a block is the first kind whose fields it has', () => {
		const log: string[] = [];
		const holder = new SourceHolder([kind('a', m => 'x' in m, log), kind('b', m => 'x' in m, log)], host);
		holder.forModel(model({ x: 1 }));
		expect(log).toEqual(['create a']);
	});

	it('dispose lets go once, leaves nothing held, and a later draw makes a new one', () => {
		const log: string[] = [];
		const holder = new SourceHolder([kind('a', m => 'a' in m, log)], host);
		holder.forModel(model({ a: 1 }));
		holder.dispose();
		holder.dispose();
		expect(holder.current).toBeNull();
		expect(log).toEqual(['create a', 'dispose a']);
		holder.forModel(model({ a: 1 }));
		expect(log).toEqual(['create a', 'dispose a', 'create a']);
	});

	it('says which kinds it was given, in order, for what lists them all (the empty block\'s buttons)', () => {
		const ks = [kind('a', () => false, []), kind('b', () => false, [])];
		expect(new SourceHolder(ks, host).kinds).toEqual(ks);
	});

	it('hands every source it makes the host it was given', () => {
		const seen: SourceHost[] = [];
		const h = { sourcePath: 'n.md' } as SourceHost;
		const k: SourceKind = { matches: () => true, create: (given) => { seen.push(given); return { dispose() {} } as unknown as BlockSource; } };
		new SourceHolder([k], h).forModel(model());
		expect(seen).toEqual([h]);
	});
});
