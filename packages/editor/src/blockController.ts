import type { BlockNote } from '@sdkxyx/rich-table-core/internal';
import { WriteQueue } from './writeQueue';
import type { SheetDefV2, TableModelV2, WorkbookV3 } from '@sdkxyx/rich-table-core/internal';
import type { StructuralOpV2 } from '@sdkxyx/rich-table-core/internal';
import { isWorkbookOp, type WorkbookOpV2 } from '@sdkxyx/rich-table-core/internal';
import { activeSheetOf, applyBatch, placeContent, type PendingOp } from './blockState';
import { genId } from '@sdkxyx/rich-table-core/internal';
import { parseTable } from '@sdkxyx/rich-table-core/internal';
import { saveForRebuild, savedFor } from '@sdkxyx/rich-table-render/internal';
import { applyThemeClass } from '@sdkxyx/rich-table-render/internal';
import { buildBlankTable } from './blankTable';
import { buildTableFromPaste } from './convertMarkdownTable';
import type { PastedRange } from '@sdkxyx/rich-table-render/internal';
import { BUILTIN_TEMPLATES } from './templates/index';
import { pick } from '@sdkxyx/rich-table-render/internal';
import type { SourceHost, SourceKind } from './blockSource';
import { SourceHolder } from './sourceHolder';
import { unsupportedSourceKind } from './unsupportedSource';
import { addBlockBanner } from '@sdkxyx/rich-table-render/internal';
import { t, tableVersionTooHighMsg } from '@sdkxyx/rich-table-render/internal';
import { CURRENT_TABLE_VERSION } from '@sdkxyx/rich-table-core/internal';
import type { BlockSettings, Surface } from './blockSettings';
import type { CtrlColButtonId } from '@sdkxyx/rich-table-render/internal';
import { readBlock } from '@sdkxyx/rich-table-core/internal';
import { renderTable } from '@sdkxyx/rich-table-render/internal';
import type { Host, Scope } from '@sdkxyx/rich-table-render/internal';
import { createScope, type EndableScope } from '@sdkxyx/rich-table-render/internal';
import { readBlockState } from './blockState';
import { planDrawing } from './drawPlan';
import { renderSheetTabBar, tabBarContainer } from '@sdkxyx/rich-table-render/internal';
import type { EmptyEntry } from './emptyEntries';
import { renderEmptyBanner, pasteEntry, templateEntry, blankEntry, type EmptyBannerContext } from './renderEmptyBanner';
import { displayTheme } from '@sdkxyx/rich-table-render/internal';
import { editPolicy } from './editPolicy';
import { commitDrawing } from '@sdkxyx/rich-table-render/internal';
import type { TableAction } from '@sdkxyx/rich-table-render/internal';
import { tableEdits, type TableOpType } from '@sdkxyx/rich-table-render/internal';
import { NATIVE, type BlockSource } from './blockSource';
import { ChoiceRegistry } from '@sdkxyx/rich-table-render/internal';


export function getEmptyTemplate(): string {
	return getTemplateContent(BUILTIN_TEMPLATES[0]?.id ?? 'demo');
}

/** Content for a template id; the first (default) template when the id is unknown, e.g. one renamed or removed since. */
export function getTemplateContent(templateId: string): string {
	const tpl = BUILTIN_TEMPLATES.find(t => t.id === templateId) ?? BUILTIN_TEMPLATES[0];
	return tpl ? pick(tpl.content) : '';
}

/** What the table of a block needs from the program it runs in. */
export interface BlockControllerDeps {
	note: BlockNote;
	/** Where the table's tree is kept for the table that replaces it (see rebuildHandoff.ts). */
	cacheKey: string;
	/** The container the block is drawn into; read when a write is queued, for the copy the next drawing stands on. */
	container: () => HTMLElement;
	/** The theme a table made now gets. */
	defaultTheme: () => string | undefined;
	/** Draws the block again, in place. */
	redraw: () => Promise<void>;
	/**
	 * What the host does the moment a write is first queued, while the drawn tree is still live: the copy the next drawing
	 * stands on. Defaults to `saveForRebuild`; a host with no tree to copy gives its own.
	 */
	saveForRebuild?: (container: HTMLElement, root: HTMLElement | null, cacheKey: string) => void;
	/** Resolves once the ops queued in this turn are all in; the batch is applied then. Defaults to a zero-delay timer. */
	endOfTurn?: () => Promise<void>;
	/** The kinds of table whose rows come from elsewhere, in the order a block is matched. */
	sourceKinds: readonly SourceKind[];
	sourcePath: string;
	/** The text of the block as the note holds it. */
	source: string;
	host: Host;
	settings: BlockSettings;
	/** Which kind of view the block is in; asked after the block is attached, not before. */
	surface: () => Surface;
	choices: () => ChoiceRegistry;
	/** The toolbar buttons the kind of table offers that do not change it. */
	actions: (source: BlockSource | null, isEmpty: boolean, can: (type: TableOpType) => boolean) => TableAction[];
	/** The sheet a search hit asked to see; undefined when none. */
	sheetHint: () => string | undefined;
	/** What the host does once a drawing is in place. */
	afterCommit: () => void;
	/** Offers the way to the page where a newer version is found, for a block saved by one; none when the host has no such page. */
	openStore?: () => void;
	/** The words of the banners for a block that cannot be drawn, for a host where "upgrade the plugin" is not the thing to say. */
	messages?: {
		tooNew?: (found: number, supported: number) => string;
		unreadable?: () => string;
	};
}

/** What only the host can say; everything else it may leave to the default. */
type Required_ = 'note' | 'source' | 'sourcePath' | 'cacheKey' | 'container' | 'host';
export type BlockControllerOptions = Pick<BlockControllerDeps, Required_> & Partial<Omit<BlockControllerDeps, Required_ | 'settings'>> & { settings?: Partial<BlockSettings> };

const DEFAULT_SETTINGS: BlockSettings = {
	themeSetting: () => '',
	newTableTheme: () => undefined,
	singleClickEdit: () => false,
	allowReadingViewEdit: () => false,
	hiddenCtrlColButtons: () => [],
};

/**
 * What a block holds of its table, and how an edit becomes a write: ops queued in one turn are applied together and
 * written once, in order, to the note. Knows nothing of the program it runs in.
 */
export class BlockController {
	// Exactly one of these two is non-null at a time: `workbook` holds a genuine multi-sheet table, `model` a plain
	// single-sheet one. A table only moves from `model` to `workbook` through an explicit "add a second sheet".
	model: TableModelV2 | null = null;
	workbook: WorkbookV3 | null = null;
	/** The table's own root, set by the drawing; null when nothing is drawn. */
	root: HTMLElement | null = null;
	readonly writes: WriteQueue;
	readonly sourceHost: SourceHost;
	readonly sources: SourceHolder;
	private pendingOps: PendingOp[] = [];
	private writeBackScheduled = false;
	/** True during the atomic swap of a drawing into the container: strips must not show while it is rebuilt. */
	isRendering = false;
	private disposed = false;
	/** One scope for each drawing under way or on the page. */
	private readonly drawings = new Set<EndableScope>();
	/** The scope of the drawing now on the page. */
	private shown: EndableScope | null = null;

	private readonly deps: BlockControllerDeps;

	constructor(options: BlockControllerOptions) {
		const choices = new ChoiceRegistry([]);
		const deps: BlockControllerDeps = this.deps = {
			defaultTheme: () => undefined,
			redraw: () => this.render(),
			sourceKinds: [],
			surface: () => 'live',
			choices: () => choices,
			actions: () => [],
			sheetHint: () => undefined,
			afterCommit: () => {},
			...options,
			settings: { ...DEFAULT_SETTINGS, ...options.settings },
		};
		this.writes = new WriteQueue(deps.note);
		this.sourceHost = {
			sourcePath: deps.sourcePath,
			rerender: () => deps.redraw(),
			writeBlock: (text) => this.insertBlock(text),
			queueCell: (op) => this.handleStructuralOp(op),
			chainWrite: (write) => this.writes.chain(write),
		};
		// Last, so it stands only for a block no kind of the host's takes.
		this.sources = new SourceHolder([...deps.sourceKinds, unsupportedSourceKind(deps.host, deps.source)], this.sourceHost);
	}

	/**
	 * The block is gone. Every drawing ends, one still under way stops at its next step, and the source of the block,
	 * with what it watches, ends. A write already queued is still written: the edit was made.
	 */
	dispose(): void {
		this.disposed = true;
		for (const scope of [...this.drawings]) this.endDrawing(scope);
		this.sources.dispose();
	}

	/** The sheet currently being shown; see `activeSheetOf`. */
	get activeModel(): TableModelV2 | null {
		return activeSheetOf({ model: this.model, workbook: this.workbook });
	}

	async handleStructuralOp(op: StructuralOpV2): Promise<void> {
		await this.queueOp({ kind: 'cell', op });
	}

	async handleWorkbookOp(op: WorkbookOpV2): Promise<void> {
		// A source's workbook (an .xlsx file's sheets) is not the block's: it must not be wrapped into one.
		if (!this.sources.current) this.convertToWorkbook();
		await this.queueOp({ kind: 'workbook', op });
	}

	/**
	 * First time a table gains a second sheet, wraps the current single-sheet `model` into a 1-sheet workbook so the
	 * workbook reducer's `create-sheet` has something to append to. A no-op if already a workbook. Never runs on load:
	 * a v2 table is never asked to become a workbook (tableVersion.ts).
	 */
	private convertToWorkbook(): void {
		if (this.workbook || !this.model) return;
		const existingIds = new Set<string>();
		const sheet: SheetDefV2 = { ...this.model, id: genId('s', existingIds) };
		this.workbook = { version: 3, activeSheetId: sheet.id, sheets: [sheet] };
		this.model = null;
	}

	/**
	 * Called for every operation the moment it is queued, before the batch is written. A theme or a fold shows at once on
	 * the table and on the copy of it kept for the rebuild: waiting for the write and the rebuild would show the old look
	 * for a moment and then the new one. Only a cell-level operation on the sheet being shown has these fields.
	 */
	private onOpQueued(pending: PendingOp, active: TableModelV2 | null): void {
		if (pending.kind !== 'cell') return;
		const op = pending.op;
		// Swap only the theme class: a blanket overwrite of the class list drops state classes such as `bt-has-strips`.
		if (op.type === 'set-theme' && this.root) {
			applyThemeClass(this.root, op.theme);
			const cachedRoot = savedFor(this.deps.cacheKey)?.querySelector<HTMLElement>('.bt-render-root');
			if (cachedRoot) applyThemeClass(cachedRoot, op.theme);
		}
		// Toggled onto the existing class list, not overwritten, since a theme class may already be present.
		if (op.type === 'toggle-collapse' && this.root && active) {
			const willCollapse = !active.collapsed;
			this.root.toggleClass('bt-collapsed', willCollapse);
			const cachedRoot = savedFor(this.deps.cacheKey)?.querySelector<HTMLElement>('.bt-render-root');
			cachedRoot?.toggleClass('bt-collapsed', willCollapse);
		}
	}

	private async queueOp(pending: PendingOp): Promise<void> {
		if (!this.model && !this.workbook) return;
		// Every op passes here, whatever called for it, so a source's rules are applied here and not only in the
		// buttons: an .xlsx table's model is the whole spreadsheet, and writing it back would inline the file.
		const source = this.sources.current;
		if (source) {
			if (!source.accepts(pending.op.type)) return;
			const routed = source.route(pending.op);
			if (routed === true) return;
			pending = isWorkbookOp(routed) ? { kind: 'workbook', op: routed } : { kind: 'cell', op: routed };
		}
		this.onOpQueued(pending, this.activeModel);

		// Queue the op — it will be applied along with any other ops that arrive in the same JS tick before the single
		// write-back fires.
		this.pendingOps.push(pending);
		if (this.writeBackScheduled) return; // already scheduled by an earlier op
		this.writeBackScheduled = true;
		// Said now, while this instance's tree is still live and before the reducers change anything: what the table shows,
		// for the one that replaces it to stand on until it is drawn (see rebuildHandoff.ts).
		// Only what the next drawing stands on while it is drawn: failing to take it must not stop the edit being written.
		try {
			(this.deps.saveForRebuild ?? saveForRebuild)(this.deps.container(), this.root, this.deps.cacheKey);
		} catch (err) {
			console.error('Rich Table: the table could not be copied for the next drawing.', err);
		}

		await (this.deps.endOfTurn ?? (() => new Promise<void>(resolve => { window.setTimeout(resolve, 0); })))();
		this.writeBackScheduled = false;

		// A cell op changes whichever sheet is active at the moment it is applied; see `applyBatch`.
		const ops = this.pendingOps;
		this.pendingOps = [];
		const newSource = applyBatch({ model: this.model, workbook: this.workbook }, ops);
		if (newSource === null) return;
		void this.writes.write(newSource).catch(() => { /* the note could not be written; nothing to tell the user the block did not */ });
	}

	/** Splices fresh content (a template, a blank table, a table from another file, what a source writes) into the code
	 *  block's current line range, replacing whatever is there, empty or not. */
	async insertBlock(content: string): Promise<void> {
		await this.writes.write(content);
	}

	/**
	 * What the user chose to begin a table with: a template, a blank table or what was on the clipboard. Round-trips the
	 * hand-authored template through parse and serialize like a real write-back does, so its own YAML formatting need not
	 * already match what the plugin writes.
	 */
	contentFor(choice: { template: string } | { blank: [number, number] } | { pasted: PastedRange }): Omit<TableModelV2, 'version'> {
		if ('template' in choice) return { ...parseTable(getTemplateContent(choice.template)), wrap: true };
		if ('blank' in choice) return buildBlankTable(choice.blank[0], choice.blank[1], this.deps.defaultTheme());
		return buildTableFromPaste(choice.pasted, this.deps.defaultTheme());
	}

	/** Puts the chosen content where it belongs: the whole block for a single table, the active sheet for a workbook. */
	async insertContent(content: Omit<TableModelV2, 'version'>): Promise<void> {
		const placed = placeContent({ model: this.model, workbook: this.workbook }, content);
		if (!placed) return;
		if (placed.kind === 'text') await this.insertBlock(placed.text);
		else await this.handleWorkbookOp(placed.op);
	}

	/**
	 * Draws the block. What a drawing registers is its own: it ends when the next drawing is in place, with the block, or
	 * here when the drawing never got that far.
	 */
	async render(): Promise<void> {
		if (this.disposed) return;
		const scope = createScope();
		this.drawings.add(scope);
		try {
			await this.draw(scope);
		} finally {
			if (this.shown !== scope) this.endDrawing(scope);
		}
	}

	private endDrawing(scope: EndableScope): void {
		this.drawings.delete(scope);
		scope.end();
	}

	private async draw(scope: EndableScope): Promise<void> {
		const tmp = createDiv();
		const read = readBlock(this.deps.source);
		const isEmpty = read.kind === 'empty';

		// ── Format-version gate ───────────────────────────────────────────────
		// A block this build cannot read is shown as it is and never written back.
		if (read.kind === 'too-new' || read.kind === 'unreadable') {
			const too = read.kind === 'too-new';
			addBlockBanner(tmp, this.deps.host, too ? 'arrow-up-circle' : 'file-question',
				too ? (this.deps.messages?.tooNew ?? tableVersionTooHighMsg)(read.version, CURRENT_TABLE_VERSION) : (this.deps.messages?.unreadable ?? (() => t('blockUnreadable')))(), {
					detail: !too ? read.yamlError : undefined,
					source: this.deps.source,
					button: too && this.deps.openStore ? { label: t('openCommunityStore'), onClick: () => { this.deps.openStore?.(); } } : undefined,
				});
			this.deps.container().empty();
			while (tmp.firstChild) this.deps.container().appendChild(tmp.firstChild);
			this.replaceDrawing(scope);
			return;
		}

		// Defer one frame so containerEl is in its final DOM position.
		// On initial load and write-back re-renders, Obsidian calls the processor
		// BEFORE inserting containerEl into .markdown-reading-view, so an immediate
		// closest() check returns null. After rAF the DOM is settled.
		// Do NOT check isConnected — CM6 may destroy/recreate live-preview widgets
		// between the render call and the rAF; rendering to a detached el is harmless.
		await new Promise<void>(r => window.requestAnimationFrame(() => r()));
		if (this.disposed) return;

		// .markdown-reading-view is the correct selector — same as v1, works after rAF.
		const surface = this.deps.surface();
		if (!this.deps.container().isConnected) this.recheckViewModeOnAttach(surface);

		try {
			// A block whose rows come from elsewhere (an .xlsx file, a task query) asks its source what to draw and how to treat
			// edits; one written in the note has no source. The source is kept while the kind stays the same, so what it
			// watches (a file, the vault's tasks) carries on across draws. An empty block is read as the default template.
			const read = await readBlockState(this.deps.source, isEmpty, this.sources, this.deps.sheetHint(), getEmptyTemplate(), parsed => {
				this.model = parsed.model;
				this.workbook = parsed.workbook;
			});
			this.model = read.state.model;
			this.workbook = read.state.workbook;
			const { source: blockSource, drawn, message, notes } = read;

			const active = this.activeModel;
			const answers = blockSource ?? NATIVE;
			const locked = answers.locked(active?.locked ?? false);
			// What the user may do right now: the surface, the lock and the format decide, the source does not.
			const policy = editPolicy({
				surface,
				readingEdit: this.deps.settings.allowReadingViewEdit(),
				locked,
				empty: isEmpty,
			});
			// What the table accepts depends on its kind (the source); the user's situation (policy) narrows it further.
			const edits = tableEdits((type) => answers.accepts(type), (effect) => policy.permits(effect), (op) => {
				if (isWorkbookOp(op)) void this.handleWorkbookOp(op);
				else void this.handleStructuralOp(op);
			});
			const actions = this.deps.actions(blockSource, isEmpty, edits.can);

			const hiddenCtrlColButtons = new Set<CtrlColButtonId>(this.deps.settings.hiddenCtrlColButtons(answers.scenario(locked)));
			const onWorkbookOp = edits.can('rename-sheet') ? (op: WorkbookOpV2) => edits.run(op) : undefined;
			const onSwitchSheet = edits.can('set-active-sheet') ? (sheetId: string) => edits.run({ type: 'set-active-sheet', sheetId }) : undefined;
			const onCreateSheet = edits.can('create-sheet') ? () => edits.run({ type: 'create-sheet' }) : undefined;

			// isEmpty's "active" is a stand-in default-template model purely for
			// version-detection plumbing (see getEmptyTemplate) — the empty-block
			// banner below renders its own multi-template preview, so skip this
			// render entirely rather than showing the default template as if it
			// were the block's real (about-to-be-overwritten) content.
			const plan = planDrawing({ message: !!message, active: !!active, empty: isEmpty, noColumns: !!active && active.columns.length === 0 && answers.accepts('insert-col') });
			if (plan.body === 'message' && message) {
				message(tmp, edits.can);
			} else if (plan.body === 'table' && active) {
				// A theme that no longer exists is drawn as the one new tables get. Only for drawing: the model
				// written back keeps the theme the note names.
				const shown = displayTheme(active.theme, this.deps.settings.themeSetting());
				// A source may draw a model built from elsewhere; `active` stays the block as saved.
				const model = drawn ?? active;
				await renderTable(
					shown === active.theme ? model : { ...model, theme: shown },
					() => this.deps.choices(),
					tmp,
					this.deps.host,
					scope,
					this.deps.sourcePath,
					{
						edits, actions, hiddenCtrlColButtons,
						columnKinds: blockSource?.columnKinds?.bind(blockSource),
						rowJump: blockSource?.jumpColumn && blockSource.openRow && blockSource.rowNote ? { column: c => blockSource.jumpColumn!(c), note: id => blockSource.rowNote!(id), open: (id, target) => blockSource.openRow!(id, target === 'current' ? false : target) } : undefined,
						onRootReady: (root) => { this.root = root; },
						isSwapping: () => this.isRendering,
						cacheKey: this.deps.cacheKey,
						getSingleClickEdit: () => this.deps.settings.singleClickEdit(),
						// A 2+-sheet workbook's sheet tabs live INSIDE the status bar (see the .bt-status-tabs
						// mount below) — the only way to switch sheets at all, so this sheet's own statusBarMode
						// preference is overridden to always show it.
						forceStatusBarPinned: !!(this.workbook && this.workbook.sheets.length > 1),
					},
				);
			}

			if (notes.length > 0) {
				const box = tmp.createDiv({ cls: 'bt-table-notes' });
				for (const text of notes) box.createDiv({ cls: 'bt-table-note', text });
			}

			// The guide for a block with nothing in it, or for a sheet a user emptied of its columns (create-sheet appends one with
			// none). In workbook mode the insert is scoped to that sheet — a workbook op, not a splice, since the block holds
			// other sheets; in plain single-sheet mode there is no workbook to scope into, so it replaces the whole block.
			// The kinds of table a source brings (an .xlsx file, a task query) are offered only for a whole empty block:
			// `xlsxSource` is honoured only on a single-sheet block's own front matter, so a sheet cannot be backed by a file.
			if (plan.guide !== 'none') {
				await renderEmptyBanner(this.bannerContext(scope), tmp, this.emptyEntries(scope, {
					template: (templateId) => this.insertContent(this.contentFor({ template: templateId })),
					blank: (rows, cols) => this.insertContent(this.contentFor({ blank: [rows, cols] })),
					paste: (pasted) => this.insertContent(this.contentFor({ pasted })),
					sources: plan.guide === 'block',
				}), BUILTIN_TEMPLATES[0]?.id ?? 'blank');
			}

			// Sheet tab bar — workbook-level chrome, rendered OUTSIDE/AFTER
			// renderTable()'s own output (which only ever renders the ONE active
			// sheet, whatever render mode — table/kanban/calendar — that sheet
			// itself is showing) so it stays visible regardless of the active
			// sheet's own view. Only shown once there are actually 2+ sheets to
			// switch between — a workbook that's been pared back down to a single
			// sheet (or one that never needed the bar in the first place) has
			// nothing to distinguish via tabs, so the bar would just be a single,
			// pointless pill; the left-toolbar "add sheet" button stays the entry
			// point for going from 1 sheet back up to 2.
			//
			// Mount point: when the active sheet is in the default table view,
			// renderTable() just built a `.bt-status-bar` whose `.bt-status-tabs`
			// child exists exactly for this (Task 9, see that element's own
			// comment in renderer.ts) — mounting there instead of appending a
			// second, separate bar matches Excel's own single-row "tabs + status"
			// layout and lets the two share the divider-driven width split. A
			// kanban/calendar active view returns out of renderTable() before
			// ever creating a status bar (that chrome doesn't apply to a board),
			// so the query comes back null and this falls back to the original
			// standalone bottom bar — the only placement that still works when
			// there's no status bar to share a row with.
			if (this.workbook && this.workbook.sheets.length > 1) {
				renderSheetTabBar({
					container: tabBarContainer(tmp),
					sheets: this.workbook.sheets,
					activeSheetId: this.workbook.activeSheetId ?? this.workbook.sheets[0]?.id ?? '',
					cacheKey: this.deps.cacheKey,
					host: this.deps.host,
					scope,
					onOp: onWorkbookOp,
					onSwitchSheet,
					onCreateSheet,
				});
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			tmp.empty();
			tmp.createDiv({ cls: 'bt-error', text: `Rich Table: ${msg}` });
		}

		if (this.disposed) return;
		this.commitRender(tmp, scope);
	}

	/**
	 * Puts the freshly drawn tree in place of the old one (see `commitDrawing`), then does what the host does once a drawing
	 * is in place.
	 */
	private commitRender(tmp: HTMLElement, scope: EndableScope): void {
		commitDrawing(this.deps.container(), tmp, this.deps.cacheKey, { begin: () => { this.isRendering = true; }, end: () => { this.isRendering = false; } });
		this.replaceDrawing(scope);
		this.deps.afterCommit();
	}

	/** `scope`'s drawing is on the page: the one it replaced ends. */
	private replaceDrawing(scope: EndableScope): void {
		const old = this.shown;
		this.shown = scope;
		if (old) this.endDrawing(old);
	}

	private bannerContext(scope: Scope): EmptyBannerContext {
		return { host: this.deps.host, scope, getRegistry: () => this.deps.choices(), sourcePath: this.deps.sourcePath };
	}

	/**
	 * The entries the guide offers, left to right: the table on the clipboard, the ways to begin as another kind of table,
	 * then each template, then a blank table. Another kind of table is a property of the whole block, so those are given only where the block is
	 * empty as a whole, not for a sheet or a table emptied of its columns, which can only be filled in.
	 */
	private emptyEntries(scope: Scope, insert: {
		template: (templateId: string) => Promise<void>;
		blank: (rows: number, cols: number) => Promise<void>;
		paste: (pasted: PastedRange) => Promise<void>;
		/** Whether the kinds of table a source brings are offered: a whole block can be one, a sheet cannot. */
		sources?: boolean;
	}): EmptyEntry[] {
		const sourceHost = { ...this.sourceHost, defaultTheme: () => this.deps.defaultTheme() };
		const deps = { host: this.deps.host, scope, defaultTheme: () => this.deps.defaultTheme() };
		return [
			pasteEntry(deps, insert.paste),
			...(insert.sources ? this.sources.kinds.flatMap(k => k.entry ? [k.entry(sourceHost)] : []) : []),
			...BUILTIN_TEMPLATES.map(tpl => templateEntry(tpl, insert.template)),
			blankEntry(deps, insert.blank),
		];
	}


	/** The reading-view check above is only meaningful once the container is in
	 *  the DOM. If it wasn't yet, re-check when it gets attached (bounded wait)
	 *  and re-render if the answer changed. */
	private recheckViewModeOnAttach(usedSurface: Surface, framesLeft = 180): void {
		window.requestAnimationFrame(() => {
			if (this.disposed) return;
			if (!this.deps.container().isConnected) {
				if (framesLeft > 0) this.recheckViewModeOnAttach(usedSurface, framesLeft - 1);
				return;
			}
			if (this.deps.surface() !== usedSurface) void this.render();
		});
	}
}
