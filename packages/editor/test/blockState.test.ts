import { describe, it, expect } from 'vitest';
import { applyBatch, activeSheetOf, type PendingOp } from '../src/blockState';
import { parseSource, parseTable } from '@sdkxyx/rich-table-core/internal';
import type { TableModelV2, WorkbookV3 } from '@sdkxyx/rich-table-core/internal';

const single = (): TableModelV2 => parseTable('columns:\n  - { id: c_a, name: A }\nrows:\n  - { id: r_a, cells: { c_a: one } }\n');
const book = (): WorkbookV3 => {
	const w = parseSource('version: 3\nactiveSheetId: s_1\nsheets:\n  - { id: s_1, name: One, columns: [{ id: c_a, name: A }], rows: [{ id: r_a, cells: { c_a: x } }] }\n  - { id: s_2, name: Two, columns: [{ id: c_a, name: A }], rows: [{ id: r_b, cells: { c_a: y } }] }\n');
	if (w.version !== 3) throw new Error('not a workbook');
	return w;
};
const cell = (op: PendingOp extends infer P ? (P extends { kind: 'cell' } ? P['op'] : never) : never): PendingOp => ({ kind: 'cell', op });

describe('activeSheetOf', () => {
	it('is the table itself for a single table', () => {
		const m = single();
		expect(activeSheetOf({ model: m, workbook: null })).toBe(m);
	});
	it('is the sheet the workbook names as active', () => {
		const w = book();
		w.activeSheetId = 's_2';
		expect(activeSheetOf({ model: null, workbook: w })?.id).toBe('s_2');
	});
	it('falls back to the first sheet when the one named is not there', () => {
		const w = book();
		w.activeSheetId = 's_gone';
		expect(activeSheetOf({ model: null, workbook: w })?.id).toBe('s_1');
	});
	it('is nothing for a workbook with no sheets, and for no block', () => {
		const w = book();
		w.sheets = [];
		expect(activeSheetOf({ model: null, workbook: w })).toBeNull();
		expect(activeSheetOf({ model: null, workbook: null })).toBeNull();
	});
});

describe('applyBatch', () => {
	it('gives nothing to write when there is neither a table nor a workbook', () => {
		expect(applyBatch({ model: null, workbook: null }, [cell({ type: 'set-theme', theme: 'academic' })])).toBeNull();
	});

	it('applies the operations in order and writes the table as text', () => {
		const state = { model: single(), workbook: null };
		const text = applyBatch(state, [
			cell({ type: 'set-cell-content', rowId: 'r_a', colId: 'c_a', value: 'two' }),
			cell({ type: 'set-cell-content', rowId: 'r_a', colId: 'c_a', value: 'three' }),
		]);
		expect(text).toContain('three');
		expect(text).not.toContain('two');
		expect(state.model.rows[0]!.cells['c_a']).toBe('three');
	});

	it('changes the table and the workbook it was given in place and never swaps them for others, as the block holds the same ones', () => {
		const model = single();
		const withModel = { model, workbook: null };
		applyBatch(withModel, [cell({ type: 'set-cell-content', rowId: 'r_a', colId: 'c_a', value: 'z' })]);
		expect(withModel.model).toBe(model);
		expect(model.rows[0]!.cells['c_a']).toBe('z');

		const workbook = book();
		const withBook = { model: null, workbook };
		applyBatch(withBook, [{ kind: 'workbook', op: { type: 'rename-sheet', sheetId: 's_1', name: 'N' } }]);
		expect(withBook.workbook).toBe(workbook);
		expect(workbook.sheets[0]!.name).toBe('N');
	});

	it('writes a table with nothing queued as it is', () => {
		const state = { model: single(), workbook: null };
		expect(applyBatch(state, [])).toContain('one');
	});

	it('applies a cell operation to the sheet that is active when it comes up, so one after a switch lands on the new sheet', () => {
		const state = { model: null, workbook: book() };
		const text = applyBatch(state, [
			{ kind: 'workbook', op: { type: 'set-active-sheet', sheetId: 's_2' } },
			cell({ type: 'set-cell-content', rowId: 'r_b', colId: 'c_a', value: 'changed' }),
		])!;
		expect(state.workbook!.sheets[1]!.rows[0]!.cells['c_a']).toBe('changed');
		expect(state.workbook!.sheets[0]!.rows[0]!.cells['c_a']).toBe('x');
		expect(text).toContain('changed');
	});

	it('applies a workbook operation to the workbook, and ignores one when the block is a single table', () => {
		const withBook = { model: null, workbook: book() };
		applyBatch(withBook, [{ kind: 'workbook', op: { type: 'rename-sheet', sheetId: 's_1', name: 'Renamed' } }]);
		expect(withBook.workbook!.sheets[0]!.name).toBe('Renamed');

		const alone = { model: single(), workbook: null };
		const before = JSON.stringify(alone.model);
		const text = applyBatch(alone, [{ kind: 'workbook', op: { type: 'rename-sheet', sheetId: 's_1', name: 'Renamed' } }]);
		expect(JSON.stringify(alone.model)).toBe(before);
		expect(text).not.toBeNull();
	});

	it('writes an empty text, the state of a new block, once the last sheet is gone', () => {
		const w = book();
		w.sheets = [w.sheets[0]!];
		w.activeSheetId = 's_1';
		const state = { model: null, workbook: w };
		expect(applyBatch(state, [{ kind: 'workbook', op: { type: 'delete-sheet', sheetId: 's_1' } }])).toBe('');
	});

	it('writes a workbook as a workbook', () => {
		const text = applyBatch({ model: null, workbook: book() }, [])!;
		expect(text).toContain('sheets:');
		expect(text).toContain('s_2');
	});

	it('does nothing to the active sheet for a cell operation when there is none', () => {
		const w = book();
		w.sheets = [];
		const text = applyBatch({ model: null, workbook: w }, [cell({ type: 'set-theme', theme: 'academic' })]);
		expect(text).toBe('');
	});
});

import { readBlockState } from '../src/blockState';
import { SourceHolder } from '../src/sourceHolder';
import type { BlockSource, Loaded, SourceKind } from '../src/blockSource';

const TABLE = 'columns:\n  - { id: c_a, name: A }\nrows:\n  - { id: r_a, cells: { c_a: one } }\n';
const BOOK = 'version: 3\nactiveSheetId: s_1\nsheets:\n  - { id: s_1, name: One, columns: [{ id: c_a, name: A }], rows: [] }\n  - { id: s_2, name: Two, columns: [{ id: c_a, name: A }], rows: [] }\n';
const noSources = () => new SourceHolder([], {} as never);
function sourceOf(load: (parsed: Parameters<BlockSource['load']>[0]) => Promise<Loaded>): SourceHolder {
	const kind: SourceKind = { matches: m => 'tasks' in m, create: () => ({ load, dispose() {} }) as unknown as BlockSource };
	return new SourceHolder([kind], {} as never);
}

describe('readBlockState', () => {
	it('reads a single table into the model and no workbook', async () => {
		const r = await readBlockState(TABLE, false, noSources(), undefined);
		expect(r.state.model?.rows[0]?.cells['c_a']).toBe('one');
		expect(r.state.workbook).toBeNull();
		expect(r.source).toBeNull();
	});

	it('reads a workbook into the workbook and no model', async () => {
		const r = await readBlockState(BOOK, false, noSources(), undefined);
		expect(r.state.model).toBeNull();
		expect(r.state.workbook?.sheets.map(s => s.id)).toEqual(['s_1', 's_2']);
	});

	it('shows the sheet a search hit asked for, when the workbook has it, and leaves the active one otherwise', async () => {
		expect((await readBlockState(BOOK, false, noSources(), 's_2')).state.workbook?.activeSheetId).toBe('s_2');
		expect((await readBlockState(BOOK, false, noSources(), 's_gone')).state.workbook?.activeSheetId).toBe('s_1');
		expect((await readBlockState(BOOK, false, noSources(), undefined)).state.workbook?.activeSheetId).toBe('s_1');
	});

	it('ignores a hit on a single table, which has no sheets', async () => {
		const r = await readBlockState(TABLE, false, noSources(), 's_2');
		expect(r.state.model).not.toBeNull();
		expect(r.state.workbook).toBeNull();
	});

	it('reads the template for a block with nothing in it, as one table, and loads no source, even one the template would match', async () => {
		const holder = sourceOf(async () => { throw new Error('asked'); });
		const r = await readBlockState('', true, holder, 's_2', 'columns:\n  - { id: c_t, name: T }\nrows: []\ntasks: { query: x }\n');
		expect(r.state.model?.columns[0]?.id).toBe('c_t');
		expect(r.state.workbook).toBeNull();
		expect(r.source).toBeNull();
		expect(holder.current).toBeNull();
	});

	it('lets go of the source it held when the block is emptied', async () => {
		const log: string[] = [];
		const kind: SourceKind = { matches: m => 'tasks' in m, create: () => ({ load: async (p: never) => ({ kind: 'table', parsed: p, notes: [] }), dispose() { log.push('dispose'); } }) as unknown as BlockSource };
		const holder = new SourceHolder([kind], {} as never);
		await readBlockState(TABLE + 'tasks: { query: x }\n', false, holder, undefined);
		expect(holder.current).not.toBeNull();
		await readBlockState('', true, holder, undefined, TABLE);
		expect(holder.current).toBeNull();
		expect(log).toEqual(['dispose']);
	});

	it('asks the source of a block that has one to load, and takes what it answers as the table', async () => {
		const seen: unknown[] = [];
		const holder = sourceOf(async parsed => {
			seen.push(parsed);
			const model = { ...(parsed.model!), rows: [{ id: 'r_z', cells: { c_a: 'from the file' } }] };
			return { kind: 'table', parsed: { model, workbook: null }, drawn: model, notes: ['a note'] };
		});
		const r = await readBlockState(TABLE + 'tasks: { query: x }\n', false, holder, undefined);
		expect(seen).toHaveLength(1);
		expect(r.source).not.toBeNull();
		expect(r.state.model?.rows[0]?.id).toBe('r_z');
		expect(r.drawn?.rows[0]?.cells['c_a']).toBe('from the file');
		expect(r.notes).toEqual(['a note']);
		expect(r.message).toBeUndefined();
	});

	it('gives the message a source answers with in place of a table, and no drawn table', async () => {
		const render = () => {};
		const holder = sourceOf(async parsed => ({ kind: 'message', parsed, render }));
		const r = await readBlockState(TABLE + 'tasks: { query: x }\n', false, holder, undefined);
		expect(r.message).toBe(render);
		expect(r.drawn).toBeUndefined();
		expect(r.notes).toEqual([]);
	});

	it('says what it has parsed before the source is asked, so a source that fails still leaves the block holding what was read', async () => {
		const holder = sourceOf(async () => { throw new Error('file is locked'); });
		let said: unknown = null;
		await expect(readBlockState(TABLE + 'tasks: { query: x }\n', false, holder, undefined, '', s => { said = s; })).rejects.toThrow('file is locked');
		expect((said as { model: { rows: unknown[] } }).model.rows).toHaveLength(1);
	});

	it('says what it has parsed even when no source is involved', async () => {
		let said: unknown = null;
		await readBlockState(TABLE, false, noSources(), undefined, '', s => { said = s; });
		expect((said as { model: unknown }).model).not.toBeNull();
	});

	it('lets a source that cannot be read fail the reading, for the block to show the error', async () => {
		const holder = sourceOf(async () => { throw new Error('file is locked'); });
		await expect(readBlockState(TABLE + 'tasks: { query: x }\n', false, holder, undefined)).rejects.toThrow('file is locked');
	});

	it('does not ask a source about a workbook: only a single table can be of a kind of source', async () => {
		const asked: unknown[] = [];
		const kind: SourceKind = { matches: () => true, create: () => { asked.push('made'); return { load: async () => { throw new Error('asked'); }, dispose() {} } as unknown as BlockSource; } };
		const r = await readBlockState(BOOK, false, new SourceHolder([kind], {} as never), undefined);
		expect(asked).toEqual([]);
		expect(r.source).toBeNull();
		expect(r.state.workbook).not.toBeNull();
	});
});

import { placeContent } from '../src/blockState';

describe('placeContent', () => {
	const content = (name: string) => ({ columns: [{ id: 'c_n', name }], rows: [], merges: [], styles: [] }) as unknown as Omit<TableModelV2, 'version'>;

	it('writes the whole block as text when it is a single table, whatever the content is', () => {
		const state = { model: single(), workbook: null };
		const placed = placeContent(state, content('Fresh'));
		expect(placed?.kind).toBe('text');
		expect((placed as { text: string }).text).toContain('Fresh');
		expect((placed as { text: string }).text).not.toContain('one');
	});

	it('writes a block that holds nothing yet as text too', () => {
		expect(placeContent({ model: null, workbook: null }, content('Fresh'))?.kind).toBe('text');
	});

	it('puts the content on the active sheet of a workbook, as an operation that keeps the sheet\'s own identity, since the other sheets are not to be lost', () => {
		const w = book();
		w.activeSheetId = 's_2';
		expect(placeContent({ model: null, workbook: w }, content('Fresh'))).toEqual({ kind: 'sheet', op: { type: 'set-sheet-content', sheetId: 's_2', content: content('Fresh') } });
	});

	it('uses the first sheet when the one named active is not there', () => {
		const w = book();
		w.activeSheetId = 's_gone';
		const placed = placeContent({ model: null, workbook: w }, content('Fresh'));
		expect((placed as { op: { sheetId: string } }).op.sheetId).toBe('s_1');
	});

	it('does nothing for a workbook with no sheet to put it on', () => {
		const w = book();
		w.sheets = [];
		expect(placeContent({ model: null, workbook: w }, content('Fresh'))).toBeNull();
	});
});
