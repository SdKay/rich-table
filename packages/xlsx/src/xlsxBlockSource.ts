/**
 * A block backed by an .xlsx file. The block holds only a small shell (`xlsxSource`, the view's size, the theme); the
 * table shown is the file's content, read again on every draw and never written into the note. Edits the file can
 * hold go to the file; the view's size goes to the shell; anything else is dropped. See the editing package's BlockSource.
 */
import { t, sourceFieldOf, type TableAction, type TableOp, type TableOpType } from '@sdkxyx/rich-table-render/internal';
import { serializeTable, serializeWorkbook, type TableModelV2 } from '@sdkxyx/rich-table-core/internal';
import type { BlockSource, EmptyEntry, Loaded, Parsed, SourceHost, SourceKind } from '@sdkxyx/rich-table-editor/internal';
import { writeXlsxOps, isXlsxWritableOp, type XlsxWritableOp } from './xlsxSource';
import { loadXlsxTable } from './xlsxTable';
import type { XlsxFiles } from './xlsxFiles';

/** What a table backed by a file takes besides what its file can hold: choosing a sheet and the view's size, which are
 *  the block's own state and are kept in the note. */
const ACCEPTED_OPS: ReadonlySet<string> = new Set(['set-active-sheet', 'set-view-width', 'set-view-height']);

/** An external program can save several times for one edit. */
export const XLSX_REFRESH_DELAY_MS = 400;

export interface XlsxSourceOptions {
	/** Told when an edit could not be written to the file; the table is then drawn again from the file as it is. */
	onWriteError?(error: unknown): void;
}

export class XlsxBlockSource implements BlockSource {
	readonly exportable = false;
	/** The block's own fields as parsed, with no rows. This is what is honest to write back. */
	private shell: TableModelV2 | null = null;
	private file: string | null = null;
	/** What is shown now (the file's content), for "detach" and for the sheet a write lands on. */
	private shown: Parsed | null = null;
	/** The sheet the user last picked. Switching is in memory only, and every draw reads the file afresh. */
	private activeSheetId: string | undefined;
	/** Writes arriving in the same turn go to the file together. */
	private pending: XlsxWritableOp[] = [];
	private writeScheduled = false;
	/** Kept while the file is the same, so a change that arrived while a draw was still reading keeps its refresh. */
	private watching: { file: string; stop: () => void } | null = null;

	constructor(private readonly host: SourceHost, private readonly files: XlsxFiles, private readonly options: XlsxSourceOptions = {}) {}

	/** Reads the file the shell names. Errors are thrown and shown as the block's error. */
	async load(parsed: Parsed): Promise<Loaded> {
		const shell = parsed.model;
		if (!shell) throw new Error('xlsx source without xlsxSource');
		this.shell = shell;
		const { file, table } = await loadXlsxTable(this.files, shell, this.host.sourcePath, this.activeSheetId);
		this.file = file;
		this.watch(file);
		this.shown = table.version === 3 ? { model: null, workbook: table } : { model: table, workbook: null };
		return { kind: 'table', parsed: this.shown };
	}

	/** View-only outright: nothing to lock. */
	locked(): boolean { return false; }

	scenario(): 'xlsxRef' { return 'xlsxRef'; }

	accepts(type: TableOpType): boolean {
		return ACCEPTED_OPS.has(type) || (!!this.files.write && isXlsxWritableOp({ type }));
	}

	route(op: TableOp): true {
		if (op.type === 'set-active-sheet') { this.activeSheetId = op.sheetId; void this.host.rerender(); }
		else if (op.type === 'set-view-width') void this.setShellSize('viewWidth', op.width);
		else if (op.type === 'set-view-height') void this.setShellSize('viewHeight', op.height);
		else if (isXlsxWritableOp(op)) void this.write(op);
		// Anything else has no honest equivalent in the file and is dropped.
		return true;
	}

	actions(): TableAction[] {
		const open: TableAction[] = this.files.open
			? [{ id: 'openExternal', label: t('openInDefaultApp'), place: 'first', run: () => { if (this.file !== null) this.files.open?.(this.file); } }]
			: [];
		return [...open, { id: 'detachXlsx', label: t('detachFromXlsx'), place: 'first', run: () => void this.detach() }];
	}

	dispose(): void {
		this.watching?.stop();
		this.watching = null;
	}

	private async setShellSize(field: 'viewWidth' | 'viewHeight', size: number | null): Promise<void> {
		if (!this.shell) return;
		if (size === null) delete this.shell[field];
		else this.shell[field] = size;
		await this.host.writeBlock(serializeTable(this.shell));
	}

	/** The sheet title a write targets: the one the file was read from. */
	private activeSheetName(): string | undefined {
		const wb = this.shown?.workbook;
		if (wb) return wb.sheets.find(s => s.id === wb.activeSheetId)?.name;
		return this.shell?.xlsxSource?.sheet;
	}

	/**
	 * Writes a batch of edits to the file: reads its current bytes, applies the batch, writes once. A successful write
	 * changes the file, which the watch turns into a redraw; a host that cannot watch is redrawn here. A failed one
	 * changes nothing, and the cell would keep the text typed into it as if saved, so the table is drawn again.
	 */
	private async write(op: XlsxWritableOp): Promise<void> {
		this.pending.push(op);
		if (this.writeScheduled) return;
		this.writeScheduled = true;
		await new Promise<void>(resolve => { window.setTimeout(resolve, 0); });
		this.writeScheduled = false;
		const ops = this.pending;
		this.pending = [];
		const file = this.file;
		const write = this.files.write?.bind(this.files);
		if (file === null || !write) return;
		try {
			const written = await writeXlsxOps(await this.files.read(file), this.activeSheetName(), ops);
			const buffer = written.buffer.slice(written.byteOffset, written.byteOffset + written.byteLength) as ArrayBuffer;
			await this.host.chainWrite(() => write(file, buffer));
			if (!this.files.watch) await this.host.rerender();
		} catch (err) {
			this.options.onWriteError?.(err);
			await this.host.rerender();
		}
	}

	/** Watches the bound file; replaced when the file changes (xlsxSource.path edited by hand). */
	private watch(file: string): void {
		if (this.watching?.file === file) return;
		this.dispose();
		if (!this.files.watch) return;
		let timer: number | null = null;
		const stop = this.files.watch(file, {
			onChange: () => {
				if (timer !== null) window.clearTimeout(timer);
				timer = window.setTimeout(() => { timer = null; void this.host.rerender(); }, XLSX_REFRESH_DELAY_MS);
			},
			// A rename does not update `xlsxSource.path` the way it does a link: it is plain text in the block.
			onRename: path => { void this.renamed(path); },
		});
		this.watching = {
			file,
			stop: () => { if (timer !== null) window.clearTimeout(timer); stop(); },
		};
	}

	private async renamed(path: string): Promise<void> {
		if (!this.shell?.xlsxSource) return;
		this.shell.xlsxSource = { ...this.shell.xlsxSource, path };
		await this.host.writeBlock(serializeTable(this.shell));
	}

	/** Writes what is shown now (the last read of the file) into the block as an ordinary table, without `xlsxSource`. */
	private async detach(): Promise<void> {
		const shown = this.shown;
		if (shown?.workbook) await this.host.writeBlock(serializeWorkbook(shown.workbook));
		else if (shown?.model) await this.host.writeBlock(serializeTable(shown.model));
	}
}

/** Tables backed by an .xlsx file, for a `BlockController`'s `sourceKinds`. */
export function xlsxSourceKind(files: XlsxFiles, options?: XlsxSourceOptions): SourceKind {
	return {
		matches: (model) => sourceFieldOf(model) === 'xlsxSource',
		create: (host) => new XlsxBlockSource(host, files, options),
		...(files.pick ? { entry: (host: SourceHost) => xlsxImportEntry(host, files) } : {}),
	};
}

/** The empty-block button for backing the block with a file. Whole blocks only. */
function xlsxImportEntry(host: SourceHost, files: XlsxFiles): EmptyEntry {
	return {
		key: 'xlsx-import',
		label: t('importFromXlsx'),
		preview: { hint: t('xlsxImportPreviewHint') },
		bind: (ctx) => {
			ctx.button.addEventListener('click', () => {
				if (ctx.inserting()) return;
				// The block names the file and nothing else: the next draw reads the file's content.
				files.pick?.(path => ctx.insert(() => host.writeBlock(serializeTable({
					version: 2, columns: [], rows: [], merges: [], styles: [], xlsxSource: { path },
				}))));
			});
		},
	};
}
