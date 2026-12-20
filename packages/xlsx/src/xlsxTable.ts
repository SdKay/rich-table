import { fmt } from '@sdkxyx/rich-table-render/internal';
import type { TableModelV2, WorkbookV3 } from '@sdkxyx/rich-table-core/internal';
import { readXlsxAsModel } from './xlsxSource';
import type { XlsxFiles } from './xlsxFiles';

export interface XlsxTable {
	/** The file the block's path named. */
	file: string;
	table: TableModelV2 | WorkbookV3;
}

/**
 * The table a block with `xlsxSource` shows: the file's content, with the view's size and the theme the block itself keeps.
 * `sheetId` is the sheet of a multi-sheet file to show. Throws for a file that is not there or cannot be read.
 */
export async function loadXlsxTable(files: XlsxFiles, shell: TableModelV2, notePath: string, sheetId?: string): Promise<XlsxTable> {
	const ref = shell.xlsxSource;
	if (!ref) throw new Error('xlsx source without xlsxSource');
	const file = files.resolve ? await files.resolve(ref.path, notePath) : ref.path;
	if (file === null) throw new Error(fmt('xlsxNotFound', { path: ref.path }));
	const table = await readXlsxAsModel(await files.read(file), ref.sheet);
	if (table.version === 3 && sheetId && table.sheets.some(s => s.id === sheetId)) table.activeSheetId = sheetId;
	// Every sheet shares the size and theme set on the block; they are put on the one that is shown.
	const active = table.version === 3 ? table.sheets.find(s => s.id === table.activeSheetId) ?? table.sheets[0] : table;
	if (active) {
		if (shell.viewWidth !== undefined) active.viewWidth = shell.viewWidth;
		if (shell.viewHeight !== undefined) active.viewHeight = shell.viewHeight;
		// The theme picker is not offered for a file (it would need an operation the file cannot hold), so a spreadsheet
		// reads best with gridlines; a theme written into the block still wins.
		active.theme = shell.theme ?? 'grid';
	}
	return { file, table };
}

/** For a page that only shows tables: what `mountEmbeds` takes as `load`, so a block backed by a file is drawn. */
export function xlsxLoader(files: XlsxFiles): (table: TableModelV2, notePath: string) => Promise<TableModelV2 | WorkbookV3 | null> {
	return async (shell, notePath) => shell.xlsxSource ? (await loadXlsxTable(files, shell, notePath)).table : null;
}
