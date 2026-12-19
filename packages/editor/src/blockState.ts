import type { SheetDefV2, TableModelV2, WorkbookV3 } from '@sdkxyx/rich-table-core/internal';
import { applyStructuralOpV2, type StructuralOpV2 } from '@sdkxyx/rich-table-core/internal';
import { applyWorkbookOp, type WorkbookOpV2 } from '@sdkxyx/rich-table-core/internal';
import { serializeTable, serializeWorkbook } from '@sdkxyx/rich-table-core/internal';
import { parseSource, parseTable } from '@sdkxyx/rich-table-core/internal';
import type { BlockSource, Loaded, Parsed } from './blockSource';
import type { SourceHolder } from './sourceHolder';

/** One queued op, tagged by which reducer it belongs to. */
export type PendingOp =
	| { kind: 'cell';     op: StructuralOpV2 }
	| { kind: 'workbook'; op: WorkbookOpV2 };

/**
 * What a block holds of its table. Exactly one of the two is non-null at a time: `workbook` holds a genuine multi-sheet
 * table, `model` a plain single-sheet one. A table only ever moves from `model` to `workbook` through an explicit "add a
 * second sheet" by the user, never automatically.
 */
export interface BlockState {
	model: TableModelV2 | null;
	workbook: WorkbookV3 | null;
}

/**
 * The sheet being shown: a plain single-sheet table, or whichever sheet the workbook names as active, falling back to the
 * first, since a workbook always has some active sheet (unlike a view, there is no "none" here).
 */
export function activeSheetOf(state: BlockState): TableModelV2 | null {
	if (state.workbook) {
		return state.workbook.sheets.find(s => s.id === state.workbook!.activeSheetId) ?? state.workbook.sheets[0] ?? null;
	}
	return state.model;
}

/**
 * Applies a batch of queued operations, in order, to the table and gives the text the block is then written as; null when
 * there is no table to write. A cell operation changes the sheet that is active at the moment it is applied, a workbook
 * operation changes the sheet list itself; a batch never holds a cell operation meant for the sheet before a switch, as a
 * switch is a workbook operation that is written and drawn on its own. Deleting the last sheet gives an empty text, the
 * state of a new block, rather than an empty `sheets: []`: the next draw then offers the templates.
 */
export function applyBatch(state: BlockState, ops: readonly PendingOp[]): string | null {
	for (const p of ops) {
		if (p.kind === 'cell') {
			const target = activeSheetOf(state);
			if (target) applyStructuralOpV2(target, p.op);
		} else if (state.workbook) {
			applyWorkbookOp(state.workbook, p.op);
		}
	}
	if (state.workbook) return state.workbook.sheets.length === 0 ? '' : serializeWorkbook(state.workbook);
	if (state.model) return serializeTable(state.model);
	return null;
}

/** What reading a block gives: its table or workbook as held, which source (if any) it has, and what that source says to draw. */
export interface ReadBlock {
	state: BlockState;
	/** The source of a block whose rows come from elsewhere; null for one written in the note. */
	source: BlockSource | null;
	/** What is shown in place of the table the note holds, when the source builds one from elsewhere. Never written. */
	drawn?: TableModelV2;
	/** What is shown in place of a table, when the source has no table to give. */
	message?: Extract<Loaded, { kind: 'message' }>['render'];
	notes: string[];
}

/**
 * Reads a block: parses its text, shows the sheet a search hit asked for, and asks the source of a block whose rows come from
 * elsewhere to load them. An empty block reads as `template`, one table and never a workbook, and has no source, which is
 * let go of if one was held. `onParsed` is told what was parsed before any source is asked. A source that cannot be read
 * throws, for the block to show the error.
 */
export async function readBlockState(text: string, isEmpty: boolean, sources: SourceHolder, hitSheetId: string | undefined, template = '', onParsed?: (state: BlockState) => void): Promise<ReadBlock> {
	const parsed = isEmpty ? parseTable(template) : parseSource(text);
	const state: BlockState = parsed.version === 3 ? { model: null, workbook: parsed } : { model: parsed, workbook: null };
	if (state.workbook && hitSheetId && state.workbook.sheets.some(sh => sh.id === hitSheetId)) {
		state.workbook.activeSheetId = hitSheetId;
	}
	// Said before the source is asked: a source that cannot be read leaves the block holding what the note says.
	onParsed?.(state);
	const source = sources.forModel(isEmpty ? null : state.model);
	const out: ReadBlock = { state, source, notes: [] };
	if (source) {
		const asParsed: Parsed = state.workbook ? { model: null, workbook: state.workbook } : { model: state.model!, workbook: null };
		const loaded = await source.load(asParsed);
		// Let go of while it was loading (the block went, or became another kind): what it began to watch since ends too.
		if (sources.current !== source) source.dispose();
		out.state = { model: loaded.parsed.model, workbook: loaded.parsed.workbook };
		if (loaded.kind === 'message') out.message = loaded.render;
		else { out.drawn = loaded.drawn; out.notes = loaded.notes ?? []; }
	}
	return out;
}

/** Where new content for a block that has none, or a sheet that has none, goes. */
export type Placed =
	| { kind: 'text'; text: string }
	| { kind: 'sheet'; op: Extract<WorkbookOpV2, { type: 'set-sheet-content' }> };

/**
 * Where content goes once the user has chosen it (a template, a blank table, what was pasted). A workbook already holds other
 * sheets, which writing the whole block would lose, so the content goes onto the sheet that is active, by an operation that
 * keeps the sheet's identity; a single table, or a block with nothing in it, is written whole. Nothing for a workbook with no
 * sheet to put it on.
 */
export function placeContent(state: BlockState, content: Omit<TableModelV2, 'version'>): Placed | null {
	if (state.workbook) {
		const sheet = activeSheetOf(state);
		if (!sheet) return null;
		return { kind: 'sheet', op: { type: 'set-sheet-content', sheetId: (sheet as SheetDefV2).id, content } };
	}
	// serializeTable writes the version itself and never reads the one on the model, so content without it is as good.
	return { kind: 'text', text: serializeTable(content as TableModelV2) };
}
