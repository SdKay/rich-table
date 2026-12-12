/** Every left-toolbar (`.bt-ctrl-col`) button renderTable() can ever build —
 *  see CTRL_COL_BUTTONS_BY_SCENARIO below for which ones actually CAN appear
 *  in a given scenario (most are mutually exclusive by construction: e.g.
 *  `openExternal`/`detachXlsx` only exist for an xlsx-backed table, the rest
 *  only for a native one). */
export type CtrlColButtonId =
	| 'openExternal' | 'detachXlsx' | 'lock' | 'autoFit' | 'transpose' | 'selectAll'
	| 'theme' | 'aggregate' | 'collapse' | 'viewSettings' | 'views' | 'newSheet'
	| 'snapshot' | 'exportXlsx' | 'editTasksQuery';

/**
 * The three mutually-exclusive states a table's ctrlCol can render in, and
 * exactly which button ids can EVER appear in each one — derived directly
 * from renderer.ts's own gating (each button's `if (...)` condition). Used
 * both to build the settings tab's three checkbox groups (settings.ts) and,
 * implicitly, to document why hiding e.g. `autoFit` in the `xlsxRef` group
 * would be meaningless — that id simply isn't offered there to begin with.
 *
 *  - `locked`: a native (non xlsx-backed) table with `locked: true` —
 *    onStructuralOp is undefined, so only the always-available buttons
 *    (lock-to-unlock, snapshot, export) ever render.
 *  - `unlocked`: a native table with `locked: false` (or absent) — every
 *    editing-affordance button renders.
 *  - `xlsxRef`: a table backed by `xlsxSource` (view-only, phase 1) — has
 *    neither onStructuralOp nor onToggleLock, only its own xlsx-specific
 *    open/detach buttons plus the universal snapshot button.
 */
export const CTRL_COL_BUTTONS_BY_SCENARIO = {
	locked:   ['lock', 'snapshot', 'exportXlsx'],
	unlocked: ['editTasksQuery', 'lock', 'autoFit', 'transpose', 'selectAll', 'theme', 'aggregate', 'collapse', 'viewSettings', 'views', 'newSheet', 'snapshot', 'exportXlsx'],
	xlsxRef:  ['openExternal', 'detachXlsx', 'snapshot'],
} satisfies Record<string, CtrlColButtonId[]>;

/** The kinds of table the toolbar's buttons are chosen for; the keys of the table above. */
export type CtrlColScenario = keyof typeof CTRL_COL_BUTTONS_BY_SCENARIO;

/** Each toolbar button's Lucide icon. The toolbar and the settings tab both draw it from here, so the two cannot
 *  show different icons for one button. Lock and collapse change with the table's state; see ctrlColButtonIcon. */
const CTRL_COL_BUTTON_ICON: Record<CtrlColButtonId, string> = {
	openExternal: 'external-link',
	detachXlsx:   'unlink',
	lock:         'lock-open',
	autoFit:      'maximize-2',
	transpose:    'flip-horizontal-2',
	selectAll:    'table',
	theme:        'palette',
	aggregate:    'sigma',
	collapse:     'fold-vertical',
	viewSettings: 'settings-2',
	views:        'layout-grid',
	newSheet:     'copy-plus',
	snapshot:     'camera',
	exportXlsx:   'folder-up',
	editTasksQuery: 'list-filter',
};

/** Settings-tab icon for one button, given which scenario group it's shown
 *  under — `lock` is the one id whose real ctrlCol icon depends on
 *  `model.locked` (renderer.ts), which the settings tab has a direct stand-in
 *  for: the `locked` scenario group always means "shows the locked-padlock
 *  icon here", `unlocked` always means "shows the open-padlock icon here". */
export function ctrlColButtonIcon(id: CtrlColButtonId, scenario: CtrlColScenario, collapsed = false): string {
	if (id === 'lock') return scenario === 'locked' ? 'lock' : 'lock-open';
	if (id === 'collapse' && collapsed) return 'unfold-vertical';
	return CTRL_COL_BUTTON_ICON[id];
}
