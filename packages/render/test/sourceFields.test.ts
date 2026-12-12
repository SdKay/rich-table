import { describe, it, expect } from 'vitest';
import { SOURCE_FIELDS, sourceFieldOf, rowsAreInTheNote } from '../src/sourceFields';
import type { SheetDefV2, TableModelV2 } from '@sdkxyx/rich-table-core/internal';

const sheet = (fields: Record<string, unknown> = {}): SheetDefV2 =>
	({ id: 's_1', name: 'S', columns: [{ id: 'c_a', name: 'A' }], rows: [], merges: [], styles: [], ...fields }) as unknown as SheetDefV2;

describe('which field of a block says its rows come from elsewhere', () => {
	it('lists the fields in the order a block is matched: xlsxSource before tasks', () => {
		expect(SOURCE_FIELDS).toEqual(['xlsxSource', 'tasks']);
	});

	it('is none for a table written in the note', () => {
		expect(sourceFieldOf(sheet())).toBeUndefined();
		expect(rowsAreInTheNote(sheet())).toBe(true);
	});

	it('names the field the block has', () => {
		expect(sourceFieldOf(sheet({ xlsxSource: { path: 'a.xlsx' } }))).toBe('xlsxSource');
		expect(sourceFieldOf(sheet({ tasks: { query: 'not done' } }))).toBe('tasks');
	});

	it('names the first in the order when a block has both, as a block is one kind of table', () => {
		expect(sourceFieldOf(sheet({ tasks: { query: 'x' }, xlsxSource: { path: 'a.xlsx' } }))).toBe('xlsxSource');
	});

	it('is not in the note for a block that has such a field, whatever else it holds', () => {
		expect(rowsAreInTheNote(sheet({ xlsxSource: { path: 'a.xlsx' } }))).toBe(false);
		expect(rowsAreInTheNote(sheet({ tasks: { query: 'x' }, columns: [] }))).toBe(false);
	});

	it('does not look at the columns: a table with none is still a table written in the note', () => {
		expect(rowsAreInTheNote(sheet({ columns: [] }))).toBe(true);
	});

	it('answers for a whole table as for a sheet', () => {
		const model = { version: 2, columns: [{ id: 'c_a', name: 'A' }], rows: [], merges: [], styles: [], tasks: { query: 'x' } } as unknown as TableModelV2;
		expect(sourceFieldOf(model)).toBe('tasks');
	});
});
