import type { SheetDefV2, TableModelV2 } from '@sdkxyx/rich-table-core/internal';

/**
 * The fields that say a block's rows come from elsewhere than the note: an .xlsx file, the tasks a query finds. In the order
 * a block is matched, as a block is one kind of table. Everything that has to tell such a block from one written in the note
 * asks here, so a kind added to this list is a kind everywhere at once.
 */
export const SOURCE_FIELDS = ['xlsxSource', 'tasks'] as const;
export type SourceField = (typeof SOURCE_FIELDS)[number];

/** The first of `SOURCE_FIELDS` the block has, or undefined for a table whose rows are in the note. */
export function sourceFieldOf(block: SheetDefV2 | TableModelV2): SourceField | undefined {
	return SOURCE_FIELDS.find(field => !!block[field]);
}

/** Whether the rows of the block are in the note. */
export function rowsAreInTheNote(block: SheetDefV2 | TableModelV2): boolean {
	return sourceFieldOf(block) === undefined;
}
