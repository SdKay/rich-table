import { describe, it, expect } from 'vitest';
import { BlockController } from '../src/blockController';
import type { BlockLines, BlockNote, ReplaceResult } from '@sdkxyx/rich-table-core/internal';
import { spliceBlock } from '@sdkxyx/rich-table-core/internal';
import { parseSource } from '@sdkxyx/rich-table-core/internal';
import type { BlockSource, SourceKind } from '../src/blockSource';

const TABLE = [
	'version: 2', 'columns:', '  - { id: c_a, name: A }',
	'rows:', '  - { id: r_1, cells: { c_a: one } }', '  - { id: r_2, cells: { c_a: two } }',
];

class MemoryNote implements BlockNote {
	readonly path = 'n.md';
	lines: string[];
	writes: string[] = [];
	constructor(body: string[]) { this.lines = ['```rich-table', ...body, '```', 'after']; }
	where(): BlockLines | null { return { lineStart: 0, lineEnd: this.lines.indexOf('```', 1) }; }
	async replace(at: BlockLines, text: string): Promise<ReplaceResult> {
		this.writes.push(text);
		this.lines = spliceBlock(this.lines.join('\n'), at.lineStart, at.lineEnd, text).split('\n');
		return 'written';
	}
	get body(): string { return this.lines.slice(1, this.lines.indexOf('```', 1)).join('\n'); }
}

const turn = () => new Promise<void>(r => setTimeout(r, 0));

function make(body = TABLE, opts: { sourceKinds?: SourceKind[] } = {}) {
	const note = new MemoryNote(body);
	const saved: string[] = [];
	const ctl = new BlockController({
		note, cacheKey: 'k', sourcePath: 'n.md',
		container: () => null as unknown as HTMLElement,
		defaultTheme: () => undefined,
		redraw: async () => {},
		sourceKinds: opts.sourceKinds ?? [],
		saveForRebuild: (_c, _r, key) => { saved.push(key); },
		endOfTurn: () => new Promise<void>(r => setTimeout(r, 0)),
	});
	const parsed = parseSource(body.join('\n'));
	if (parsed.version === 3) ctl.workbook = parsed; else ctl.model = parsed;
	return { ctl, note, saved };
}

describe('BlockController', () => {
	it('writes the ops of one turn once, in the order they came', async () => {
		const { ctl, note } = make();
		void ctl.handleStructuralOp({ type: 'insert-row', afterRowId: null });
		void ctl.handleStructuralOp({ type: 'insert-row', afterRowId: null });
		await turn(); await turn();
		expect(note.writes).toHaveLength(1);
		expect(note.body.match(/id: r_/g)?.length).toBe(4);
	});

	it('takes the copy the next drawing stands on once for the turn, before anything is applied', async () => {
		const { ctl, note, saved } = make();
		void ctl.handleStructuralOp({ type: 'insert-row', afterRowId: null });
		void ctl.handleStructuralOp({ type: 'insert-row', afterRowId: null });
		expect(saved, 'taken in the turn the first op arrives, not after the wait').toEqual(['k']);
		expect(note.writes).toHaveLength(0);
		await turn(); await turn();
		expect(saved).toEqual(['k']);
	});

	it('skips an op that names a row the table no longer has, and writes the rest', async () => {
		const { ctl, note } = make();
		void ctl.handleStructuralOp({ type: 'delete-row', rowId: 'r_gone' } as never);
		void ctl.handleStructuralOp({ type: 'delete-row', rowId: 'r_1' } as never);
		await turn(); await turn();
		expect(note.body).not.toContain('r_1');
		expect(note.body).toContain('r_2');
	});

	it('does nothing for a block that holds no table: no copy is taken and nothing is written', async () => {
		const note = new MemoryNote([]);
		const saved: string[] = [];
		const ctl = new BlockController({ note, cacheKey: 'k', sourcePath: 'n.md', container: () => null as unknown as HTMLElement, defaultTheme: () => undefined, redraw: async () => {}, sourceKinds: [], saveForRebuild: (_c, _r, key) => { saved.push(key); }, endOfTurn: () => Promise.resolve() });
		await ctl.handleStructuralOp({ type: 'insert-row', afterRowId: null });
		await turn();
		expect(saved).toEqual([]);
		expect(note.writes).toHaveLength(0);
	});

	it('still writes, now and later, when the copy for the next drawing cannot be taken', async () => {
		// The copy only lets the next drawing stand on something while it is drawn; failing to take it must not stop the edit
		// from being written, nor leave the block unable to write the next one.
		const { ctl, note } = make();
		let fail = true;
		(ctl as unknown as { deps: { saveForRebuild: () => void } }).deps.saveForRebuild = () => { if (fail) throw new Error('no tree'); };
		await ctl.handleStructuralOp({ type: 'insert-row', afterRowId: null }).catch(() => undefined);
		await turn(); await turn();
		expect(note.writes, 'the edit whose copy failed was dropped').toHaveLength(1);
		fail = false;
		void ctl.handleStructuralOp({ type: 'insert-row', afterRowId: null });
		await turn(); await turn();
		expect(note.writes, 'the block never wrote again').toHaveLength(2);
	});

	it('turns a single table into a workbook when the first sheet is added, and not before', async () => {
		const { ctl } = make();
		expect(ctl.workbook).toBeNull();
		void ctl.handleWorkbookOp({ type: 'create-sheet' });
		expect(ctl.workbook?.sheets).toHaveLength(1);
		expect(ctl.model).toBeNull();
		await turn(); await turn();
	});

	it('drops an op the source of the block does not accept, and writes nothing for it', async () => {
		const source = { accepts: (t: string) => t !== 'insert-row', route: (op: unknown) => op, dispose() {} } as unknown as BlockSource;
		const kind: SourceKind = { matches: () => true, create: () => source };
		const { ctl, note } = make(TABLE, { sourceKinds: [kind] });
		ctl.sources.forModel(ctl.model);
		await ctl.handleStructuralOp({ type: 'insert-row', afterRowId: null });
		await turn(); await turn();
		expect(note.writes).toHaveLength(0);
	});

	it('hands the write to the source when it takes the op itself', async () => {
		const seen: string[] = [];
		const source = { accepts: () => true, route: (op: { type: string }) => { seen.push(op.type); return true; }, dispose() {} } as unknown as BlockSource;
		const kind: SourceKind = { matches: () => true, create: () => source };
		const { ctl, note } = make(TABLE, { sourceKinds: [kind] });
		ctl.sources.forModel(ctl.model);
		await ctl.handleStructuralOp({ type: 'insert-row', afterRowId: null });
		await turn(); await turn();
		expect(seen).toEqual(['insert-row']);
		expect(note.writes).toHaveLength(0);
	});
});
