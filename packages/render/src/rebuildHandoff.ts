import { registerHoverState } from './renderHoverHandoff';
import { registerSelectedCell } from './renderSelectionHandoff';
import { registerCalendarMonth, clearCalendarMonth } from './renderCalendar';
import { clearAllLiveEdits } from './renderEditHandoff';
import { belongsToRoot } from './renderOwnScope';
import { stripSearchMarks } from './searchHighlight';

/**
 * What a table hands to the one that replaces it. A write to the note makes the page throw the old table away and draw a
 * new one over a blank container, which takes a while (one render per cell). The old table says, while its tree is still
 * there, what it was showing: a copy of its tree to stand in until the new one is drawn, and the few facts a copy cannot
 * carry (whether the strips were showing, which cell was selected, which month a calendar was on). Cross-instance by
 * design: the new table cannot reach the old one's tree, so the old one leaves these here, under a key both know.
 *
 * Module-level, keyed by "sourcePath:lineStart" for a table of the note.
 */
const saved = new Map<string, HTMLElement>();

/**
 * Said by the table that is about to be written, before anything changes: its tree (content, hover strips, the look of an
 * edit in progress) as the user sees it, and the facts a copy cannot carry. The copy lets the new table stand on a drawing
 * that is never blank or without height, which would drop the strips and, by collapsing the page, throw the scroll position
 * and move the table out of view.
 *
 * `root` is the table's own root, null when it has none yet. Own-root-only, never a blanket query: a table nested in one of
 * this table's cells can have its own strips showing and its own selected cell, and a query from the outer root would reach it.
 */
export function saveForRebuild(container: HTMLElement, root: HTMLElement | null, cacheKey: string): void {
	// Reading the class is more robust than :hover: it also captures the "strips pinned open because a menu is up" case.
	registerHoverState(cacheKey,
		!!root && Array.from(root.querySelectorAll('.bt-strip-visible')).some(el => belongsToRoot(el, root)));
	// Exactly one `.bt-selected` element is a single selected cell; a drag selection paints the same class across a range,
	// which this single-cell hand-over does not cover, so anything other than one match registers nothing.
	const selectedEls = root
		? Array.from(root.querySelectorAll<HTMLElement>('.bt-selected')).filter(el => belongsToRoot(el, root))
		: [];
	const onlySelected = selectedEls.length === 1 ? selectedEls[0] : undefined;
	const selRow = parseInt(onlySelected?.dataset.row ?? '-1');
	const selCol = parseInt(onlySelected?.dataset.col ?? '-1');
	registerSelectedCell(cacheKey, selRow >= 0 && selCol >= 0 ? { row: selRow, col: selCol } : null);
	// A calendar's displayed month is a local change of the tree: the only place that knows it is the root's own dataset,
	// stamped on every move between months. Read it now, before the rebuild takes the root away.
	const calYear = root?.dataset.btCalYear;
	const calMonth = root?.dataset.btCalMonth;
	if (calYear !== undefined && calMonth !== undefined) {
		registerCalendarMonth(cacheKey, Number(calYear), Number(calMonth));
	}
	const snapshot = container.cloneNode(true) as HTMLElement;
	stripSearchMarks(snapshot);
	saved.set(cacheKey, snapshot);
}

/**
 * Put by the new table into its blank container, as a placeholder, after taking from the copy the two things that cannot
 * survive a clone:
 *  1. Editors are static copies with no event bindings. Left editable they would invite the user to type into a dead node
 *     for a moment, and the input would be lost. They are made look-but-don't-touch.
 *  2. The strips' positions were worked out against the old root's geometry; in the new container (especially when a scroll
 *     jump is under way) they would put the strips far from the table. They keep their visible class, so the table does not
 *     look like it lost the hover, and lose the stale positions: the real hand-over places them once the new tree is in.
 */
export function injectSaved(container: HTMLElement, cacheKey: string): void {
	const cached = saved.get(cacheKey);
	if (!cached) return;
	const clone = cached.cloneNode(true) as HTMLElement;
	clone.querySelectorAll<HTMLElement>('[contenteditable="true"]').forEach(el => {
		el.setAttribute('contenteditable', 'false');
		el.removeAttribute('tabindex');
	});
	clone.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach(el => {
		el.readOnly = true;
	});
	clone.querySelectorAll<HTMLElement>('.bt-strip-visible').forEach(el => {
		el.style.removeProperty('--strip-top');
		el.style.removeProperty('--strip-left');
		el.style.removeProperty('--strip-width');
		el.style.removeProperty('--strip-height');
	});
	while (clone.firstChild) container.appendChild(clone.firstChild);
}

/** The copy kept for a table, or undefined. */
export function savedFor(cacheKey: string): HTMLElement | undefined {
	return saved.get(cacheKey);
}

/**
 * Lets go of everything left under the key. A nested table's key is unique per mount and nothing will look it up again once
 * its table is done, unlike the stable key of a table of the note, which the next instance reads on purpose; without this a
 * write on (or containing) a nested table would leave its copy and its registrations behind for good.
 */
export function forgetRebuild(cacheKey: string): void {
	saved.delete(cacheKey);
	registerHoverState(cacheKey, false);
	registerSelectedCell(cacheKey, null);
	clearAllLiveEdits(cacheKey);
	clearCalendarMonth(cacheKey);
}
