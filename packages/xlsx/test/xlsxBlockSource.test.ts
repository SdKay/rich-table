import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createWorkbook, addWorksheet } from '@office-kit/xlsx/workbook';
import { setCell } from '@office-kit/xlsx/worksheet';
import { workbookToBytes } from '@office-kit/xlsx/io';
import { XlsxBlockSource, xlsxSourceKind } from '../src/xlsxBlockSource';
import { XLSX_REFRESH_DELAY_MS } from '../src/xlsxWatch';
import { readXlsxAsModel } from '../src/xlsxSource';
import { xlsxLoader } from '../src/xlsxTable';
import type { XlsxFileEvents, XlsxFiles } from '../src/xlsxFiles';
import type { TableModelV2 } from '@sdkxyx/rich-table-core/internal';
import type { SourceHost } from '@sdkxyx/rich-table-editor/internal';

async function bytes(): Promise<ArrayBuffer> {
	const wb = createWorkbook();
	const sheet = addWorksheet(wb, 'S');
	setCell(sheet, 1, 1, 'Name');
	setCell(sheet, 2, 1, 'one');
	const out = await workbookToBytes(wb);
	return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
}

const shell = (): TableModelV2 => ({ version: 2, columns: [], rows: [], merges: [], styles: [], xlsxSource: { path: 'a.xlsx' } });

async function make(extra: Partial<XlsxFiles> = {}) {
	let data = await bytes();
	const seen = { written: 0, rerender: 0, blocks: [] as string[], events: null as XlsxFileEvents | null, stopped: 0 };
	const files: XlsxFiles = {
		read: async () => data,
		write: async (_f, b) => { data = b; seen.written++; },
		watch: (_f, on) => { seen.events = on; return () => { seen.stopped++; }; },
		...extra,
	};
	const host: SourceHost = {
		sourcePath: 'n.md',
		rerender: async () => { seen.rerender++; },
		writeBlock: async text => { seen.blocks.push(text); },
		queueCell: async () => {},
		chainWrite: write => write(),
	};
	const source = new XlsxBlockSource(host, files);
	const loaded = await source.load({ model: shell(), workbook: null });
	return { source, seen, loaded, data: () => data, files };
}

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', { setTimeout, clearTimeout }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('a table backed by a file', () => {
	it('shows the file, with gridlines, and keeps it out of the note', async () => {
		const { loaded } = await make();
		const model = loaded.kind === 'table' ? loaded.parsed.model : null;
		expect(model?.columns.map(c => c.name)).toEqual(['Name']);
		expect(model?.theme).toBe('grid');
	});

	it('writes a cell to the file, not to the note', async () => {
		const { source, seen, data } = await make();
		source.route({ type: 'set-cell-content', rowId: 'r_2', colId: 'c_1', value: 'two' });
		await vi.waitFor(() => expect(seen.written).toBe(1));
		expect(seen.blocks).toEqual([]);
		const after = await readXlsxAsModel(data());
		expect(after.version === 3 ? null : after.rows[0]?.cells).toEqual({ c_1: 'two' });
	});

	it('takes no edit when the host cannot write', async () => {
		const { source } = await make({ write: undefined });
		expect(source.accepts('set-cell-content')).toBe(false);
		expect(source.accepts('set-active-sheet')).toBe(true);
	});

	it('draws again once for a burst of changes, and not at all after it is let go of', async () => {
		const { source, seen } = await make();
		seen.events!.onChange();
		seen.events!.onChange();
		await vi.advanceTimersByTimeAsync(XLSX_REFRESH_DELAY_MS);
		expect(seen.rerender).toBe(1);
		seen.events!.onChange();
		source.dispose();
		await vi.advanceTimersByTimeAsync(XLSX_REFRESH_DELAY_MS);
		expect(seen.rerender).toBe(1);
		expect(seen.stopped).toBe(1);
	});

	it('writes the new path into the block when the file is renamed', async () => {
		const { seen } = await make();
		seen.events!.onRename('b.xlsx');
		await vi.runAllTimersAsync();
		expect(seen.blocks[0]).toContain('b.xlsx');
	});

	it('offers opening and picking only when the host can', async () => {
		const { source, files } = await make();
		expect(source.actions().map(a => a.id)).toEqual(['detachXlsx']);
		expect(xlsxSourceKind(files).entry).toBeUndefined();
		expect(xlsxSourceKind({ ...files, pick: () => {} }).entry).toBeDefined();
	});

	it('says which file is missing', async () => {
		await expect(make({ resolve: () => null })).rejects.toThrow('a.xlsx');
	});

	it('loads for a page that only shows tables, and leaves a table in the note alone', async () => {
		const { files } = await make();
		const load = xlsxLoader(files);
		expect((await load(shell(), 'n.md'))?.version).toBe(2);
		expect(await load({ version: 2, columns: [], rows: [], merges: [], styles: [] }, 'n.md')).toBeNull();
	});
});
