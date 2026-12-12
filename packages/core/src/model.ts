// ─────────────────────────────────────────────────────────────────────────────
// Block model — ID-based; the block's YAML is the sole data source
// ─────────────────────────────────────────────────────────────────────────────

/** Aggregate/summary-row statistic types, computed over a column's visible cells. */
export type AggType = 'sum' | 'avg' | 'min' | 'max' | 'count';

/** Column definition for v2 (adds stable `id`). */
export interface ColumnDefV2 {
	/** Keys of the block this build does not know, kept as read so a write does not lose them. */
	extra?: Record<string, unknown>;
	id: string;
	name: string;
	hidden?: boolean;
	type?: string;
	width?: number;
	align?: 'left' | 'center' | 'right';
	/** Values to SHOW for this column (empty/absent = no filter). Lives on the
	 *  column itself — deleting the column drops its filter for free. */
	filter?: string[];
	/** Whether text wraps inside the column. Absent = the table's `wrap`, else yes. An auto-width column that wraps
	 *  shares out the room the view leaves; one that does not is as wide as its longest line. */
	wrap?: boolean;
	/** In a table with `tasks`, which property of each task the column shows (see `src/tasks/taskFields.ts`). */
	field?: string;
}

/**
 * Data row for v2.  Does NOT include the header row — headers are derived
 * from `columns[].name` and never stored in rows[].
 * Missing colId keys in `cells` are treated as empty string "".
 */
export interface RowDefV2 {
	/** Keys of the block this build does not know, kept as read so a write does not lose them. */
	extra?: Record<string, unknown>;
	/** Cells and formulas under a column id the table does not have, kept as read so a write does not lose them. */
	strayCells?: Record<string, string>;
	strayFormulas?: Record<string, string>;
	id: string;
	hidden?: boolean;
	height?: number;
	cells: Record<string, string>; // colId → cell content (always string)
	/** Formula source per column, only present for cells that are formulas.
	 *  `cells[colId]` still holds the cached computed result in the same
	 *  plain-string shape as a literal value — every existing reader of
	 *  `cells` (aggregate/chart rows, sort, filter, clipboard) keeps working
	 *  unchanged. See src/formula.ts for the evaluator. */
	formulas?: Record<string, string>;
}

/** Merge range for v2, referenced by row/col IDs. */
export interface MergeRangeV2 {
	/** Keys of the block this build does not know, kept as read so a write does not lose them. */
	extra?: Record<string, unknown>;
	anchor: string; // "rowId.colId"  — top-left origin
	end:    string; // "rowId.colId"  — bottom-right extent
}

/**
 * Style rule for v2.  `target` is an ID-based string:
 *   "r_abc"                        whole row
 *   "c_abc"                        whole column
 *   "r_abc.c_def"                  single cell
 *   "r_abc:r_xyz"                  row range
 *   "c_abc:c_xyz"                  column range
 *   "r_abc.c_def:r_xyz.c_ghi"     rectangle
 */
export interface StyleRuleV2 {
	/** Keys of the block this build does not know, kept as read so a write does not lose them. */
	extra?: Record<string, unknown>;
	target: string;
	bg?: string;
	color?: string;
	bold?: boolean;
	italic?: boolean;
	size?: number;
	/** Overrides the column's whole-column default (`ColumnDefV2.align`) for
	 *  whatever this target covers — a header cell, a single data cell, or a
	 *  range. See resolveStylesV2/resolveHeaderStylesV2 (styleTarget.ts) for
	 *  the fallback: no matching rule sets align → falls back to the column's
	 *  own `align` field, not left unset. */
	align?: 'left' | 'center' | 'right';
}

/**
 * An additional named view over the same rows/columns — currently just an
 * alternate RENDER MODE (table vs kanban vs calendar), not an independent
 * filter/sort/hidden-column scope. Deliberately scoped-down v1: filter/sort/
 * aggregate/hidden stay the single table-wide fields they already are
 * (ColumnDefV2.filter, TableModelV2.sort/aggregate, .hidden), shared by every
 * view — a kanban or calendar view respects whatever filter is currently
 * active, it just can't have a DIFFERENT one from the table view. Per-view-
 * independent filter/sort is real, wanted follow-up work, deliberately
 * deferred: it would require every render-time reader of those fields
 * (isRowFiltered, applySortForDisplay, activeAggTypes, every `.hidden` check)
 * to resolve through "current view, else table-wide default" instead of
 * reading the table-wide field directly — a much larger, separate change
 * than standing up view *switching* itself.
 */
export interface ViewDefV2 {
	/** Keys of the block this build does not know, kept as read so a write does not lose them. */
	extra?: Record<string, unknown>;
	id: string;
	/** Absent = derive the display name from the current column header (see
	 *  viewDisplayName, renderViews.ts) — e.g. a kanban view stays labeled
	 *  after its group-by column even if that column is later renamed, with
	 *  no separate bookkeeping needed. Only set once the user explicitly
	 *  renames the view (rename-view), at which point it "detaches" from the
	 *  column and stays whatever they typed regardless of future renames. */
	name?: string;
	type: 'table' | 'kanban' | 'calendar';
	/** Present when type === 'kanban': which column's value groups rows into
	 *  lanes. Must be a choice-type column (see choiceRegistry.ts) — an "no
	 *  value" lane covers rows whose cell is empty or not one of the type's
	 *  defined options. */
	kanban?: { groupByColId: string; extra?: Record<string, unknown> };
	/** Present when type === 'calendar': which `type: date` column places a
	 *  row on the grid. A row whose cell is empty (or fails to parse as
	 *  YYYY-MM-DD — see renderDateCell.ts) has no day to sit on and is listed
	 *  in an "Unscheduled" tray below the grid instead. */
	calendar?: { dateColId: string; extra?: Record<string, unknown> };
}

/** Full table model for v2. */
export interface TableModelV2 {
	/** Keys of the block this build does not know, kept as read so a write does not lose them. */
	extra?: Record<string, unknown>;
	/** Summary rows this build does not have, kept as read with the place each had among them. */
	unknownAggregates?: { at: number; view: unknown }[];
	/** Views of a kind this build does not draw, kept as read with the place each had among the views. */
	unknownViews?: { at: number; view: unknown }[];
	version: 2;
	title?: string;
	columns: ColumnDefV2[];
	rows: RowDefV2[];                    // data rows only — no header
	merges: MergeRangeV2[];
	styles: StyleRuleV2[];
	footer?: string | string[];
	locked?: boolean;
	theme?: string;   // e.g. 'academic' | 'grid' — absent = default (see src/themes/)
	/** When true, only the title (if any) and header row render; body and footer are hidden. */
	collapsed?: boolean;
	/** False hides the header row: the columns keep their names, they are just not drawn. Absent = shown. */
	header?: false;
	/** Display-only row sort — never reorders `rows[]` itself, applied at render time. */
	sort?: { colId: string; dir: 'asc' | 'desc'; extra?: Record<string, unknown> };
	/** Active summary/aggregate rows, table-wide (not per-column) — array order is
	 *  render order, set by dragging a summary row's selector-strip grip. Each
	 *  active type computes a value for every column where that's meaningful
	 *  (numeric cells for sum/avg/min/max, any non-empty cell for count) and
	 *  leaves the rest blank — see `computeAggregateValue` in renderAggregate.ts. */
	aggregate?: AggType[];
	/** Additional views beyond the implicit default "Table" view (absent/no
	 *  activeViewId match = render the default table, exactly like a table with
	 *  no `views` field at all — this is what makes `views` purely additive:
	 *  a table written before this feature existed has no `views` field and
	 *  renders identically to today, no migration needed). */
	views?: ViewDefV2[];
	/** Which entry in `views` is currently shown; absent or unmatched = the
	 *  default Table view (today's plain rendering). */
	activeViewId?: string;
	/** Freezes the header row plus the first `freezeRows` data rows so they
	 *  stay visible while scrolling — a position (like Excel's freeze panes),
	 *  not a set of row IDs: reordering rows changes which rows end up in the
	 *  frozen region, the count itself doesn't move. 0 = header only frozen,
	 *  absent = no row freeze (header scrolls away like today). Rejected by
	 *  the reducer (see canFreezeRows in operations.ts) if it would split a
	 *  vertical merge across the boundary. */
	freezeRows?: number;
	/** Column-axis mirror of `freezeRows` — freezes the first `freezeCols`
	 *  columns. */
	freezeCols?: number;
	/** The default for every column's `wrap`. Absent = wrap. */
	wrap?: boolean;
	/** Manual view width in px. Absent = auto (hug the table's natural width,
	 *  capped at the container, with horizontal scroll for wider tables) —
	 *  today's behaviour, so absence keeps old tables rendering identically. */
	viewWidth?: number;
	/** Manual view height in px. Absent = auto: grow with content up to the
	 *  visible viewport, then scroll inside the view (so a frozen header/row
	 *  always has a real scroll container to stick against, and a scrollbar
	 *  appears only when the table can't fully fit). */
	viewHeight?: number;
	/** Absent/'pinned' = the status bar is shown. 'hover' is the stored value
	 *  for "hidden" (view-settings "Show status bar" off) — the name is kept
	 *  because it already round-trips in existing notes. A 2+-sheet workbook
	 *  always shows the bar regardless (its sheet tabs live there). */
	statusBarMode?: 'pinned' | 'hover';
	/** Width in px of the status bar's right-hand section (stats + the custom
	 *  scrollbar), dragged via the divider between it and the sheet-tabs/stats
	 *  area on the left. Absent = a fixed initial width. */
	statusBarScrollWidth?: number;
	/** Visual zoom, as a percentage (100 = actual size) — applied as a native
	 *  CSS `zoom` on the rendered root (renderer.ts). Unlike `transform:
	 *  scale()`, `zoom` reserves real, visually-scaled layout space for its
	 *  subtree, so content after the table is pushed down/right correctly
	 *  instead of overlapping — the tradeoff is that a too-narrow view can
	 *  reflow/rewrap at the new effective size, which is expected and
	 *  accepted (same as the browser's own page-zoom). Absent = 100 — an old
	 *  table with no zoom field renders identically to before this feature
	 *  existed. Clamped to [ZOOM_MIN, ZOOM_MAX] wherever it's set
	 *  (operations.ts's `set-zoom` reducer). Same per-sheet treatment as
	 *  viewWidth/viewHeight: lives on TableModelV2 itself, so a workbook's
	 *  SheetDefV2 inherits its own independent zoom automatically via that
	 *  extension, with no separate multi-sheet-aware plumbing needed. */
	zoom?: number;
	/** When present, this table's `columns`/`rows`/`merges`/`styles` are NOT the
	 *  data source — they're read (view-only, phase 1) from an external .xlsx
	 *  file instead, resolved the same way a wikilink target resolves (relative
	 *  to the note, via `metadataCache.getFirstLinkpathDest`). See
	 *  `src/xlsxSource.ts` for the actual conversion; `columns`/`rows` are
	 *  regenerated fresh on every read and never trusted from what's on disk in
	 *  the code block for this kind of table — nothing here is written back. */
	xlsxSource?: { path: string; sheet?: string; extra?: Record<string, unknown> };
	/** When present, the rows are the tasks a Tasks-plugin style query finds in the vault, read fresh on every
	 *  render and never written to the note: only `query`, `groups` and the column list (`columns[].field`) are saved.
	 *  `groups`: draw a heading row before each `group by` group (off when absent). */
	tasks?: { query: string; groups?: boolean; extra?: Record<string, unknown> };
}

// ─────────────────────────────────────────────────────────────────────────────
// V3 — multi-sheet workbook container
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One sheet inside a multi-sheet workbook. Deliberately shaped as
 * `TableModelV2` PLUS a few sheet-identity/tab-styling fields, not a
 * redefinition — a sheet's own data (columns/rows/merges/styles/views/...) is
 * exactly what a single-sheet v2 table already is, so every existing
 * consumer (`applyStructuralOpV2`, `renderTable`, `parseModelFields`,
 * `serializeModelFields`) can take a `SheetDefV2` anywhere it expects a
 * `TableModelV2` with zero adapter code. `version` is carried along (always
 * `2`) purely for structural compatibility with `TableModelV2` — it is never
 * written into a sheet's own YAML entry (only the WORKBOOK's outer `version:
 * 3` is meaningful on disk); see `serializeWorkbook` in serializer.ts.
 */
export interface SheetDefV2 extends TableModelV2 {
	id: string;
	/** Absent = "Sheet N" fallback derived from position at render time. */
	name?: string;
	/** Right-click "set style" — the tab's own background/text color, distinct
	 *  from any cell/row/column style inside the sheet's grid. */
	tabColor?: string;
	tabTextColor?: string;
}

/**
 * Multi-sheet workbook container. Its `version: 3` is only the tag that tells it from a single table in memory; on
 * disk a workbook is version 2 like any table, told apart by `sheets`. A table only ever becomes
 * this shape once the user explicitly adds a second sheet (see
 * `workbookOperations.ts`'s `create-sheet`); opening/parsing an existing v2
 * table never auto-converts it, and deleting back down to zero sheets
 * collapses the whole code block back to an empty block (same "insert
 * template / insert blank table" banner a brand-new block shows) rather than
 * persisting an empty `sheets: []` shell.
 */
export interface WorkbookV3 {
	version: 3;
	/** Keys of the block this build does not know, kept as read so a write does not lose them. */
	extra?: Record<string, unknown>;
	title?: string;
	/** Absent or unmatched = falls back to `sheets[0]` — unlike
	 *  `TableModelV2.activeViewId`, a workbook always has SOME active sheet;
	 *  there's no "default" state to fall back to. */
	activeSheetId?: string;
	sheets: SheetDefV2[];
}

// ─────────────────────────────────────────────────────────────────────────────

export interface ChoiceOption {
	value: string;
	label?: string;
	color?: string;
}

export interface ChoiceType {
	id: string;
	options: ChoiceOption[];
}
