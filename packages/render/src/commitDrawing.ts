import { settleRenderedTables } from './renderAutofit';
import { takeHoverState } from './renderHoverHandoff';
import { RESTORE_FOCUS_ATTR } from './renderSheetTabs';

/** Whether the container is being swapped: the drawing asks, so that nothing shows strips while it has no root. */
export interface Swapping {
	begin(): void;
	end(): void;
}

/**
 * Puts the freshly drawn tree in place of the old one, then repairs what a swap loses: focus in a resumed editor, the
 * hover the old root had, the title's pull variable. Needs only the tree, so it is apart from everything that decides what
 * to draw. What a host does after a drawing (the search marks) is left to the caller.
 */
export function commitDrawing(container: HTMLElement, drawn: HTMLElement, cacheKey: string, swapping: Swapping): void {
	// NOTE: the placeholder snapshot is captured from the LIVE DOM at write-back
	// time, not here — a snapshot at the end of a drawing would be the pristine,
	// never-hovered base state (strips hidden), i.e. exactly the "zeroed" look we're
	// trying to avoid injecting.

	// Atomic swap: guard so showEdgeStrips rejects any attempt to display strips
	// during the window between container.empty() and the new root being in DOM.
	swapping.begin();
	try {
		container.empty();
		while (drawn.firstChild) {
			container.appendChild(drawn.firstChild);
		}
		// Force a synchronous reflow so the next getBoundingClientRect() reads the
		// settled layout, then clear the guard.
		void container.getBoundingClientRect();
	} finally {
		swapping.end();
	}

	// These read live layout, so they run here, after the swap, not inside renderTable()
	// (which renders into the detached tree where every measurement is 0).
	settleRenderedTables(container);

	// A resumed edit builds its editor DURING the render pass, while the cell is
	// still part of the off-screen tree — a detached element can't actually receive
	// focus, so `enterEditMode`'s own `.focus()` call silently no-ops there. The
	// editor exists and shows the right draft text, but isn't focused, so typing
	// does nothing until the user clicks it again. Now that the tree is live, retry
	// focusing whichever editor (if any) still carries `.bt-editing` after the swap.
	const resumedEditor = container.querySelector<HTMLElement>(
		'.bt-editing .bt-cell-editor, .bt-editing .bt-date-input, .bt-sheet-tab-renaming .bt-sheet-tab-input',
	);
	if (resumedEditor) {
		resumedEditor.focus();
		if (resumedEditor.isContentEditable) {
			const range = activeDocument.createRange();
			range.selectNodeContents(resumedEditor);
			activeWindow.getSelection()?.removeAllRanges();
			activeWindow.getSelection()?.addRange(range);
		}
	}

	// The tab the keyboard was on when it switched sheets (renderSheetTabs.ts): the strip was built detached, so it asks here.
	container.querySelector<HTMLElement>(`[${RESTORE_FOCUS_ATTR}]`)?.focus();

	const rootEl = container.querySelector<HTMLElement>('.bt-render-root');
	// If this rebuild was triggered by a write-back while the table's hover
	// strips were showing (mouse over the table, or strips pinned by an open
	// menu), the brand-new root has never received a mouseenter — its strips
	// start hidden and stay hidden until the next real mousemove, reading as a
	// brief "drops out of hover, then recovers" flicker even though the mouse
	// never left. A synchronous `:hover` check here can't fix it: the browser's
	// :hover recalc for a just-inserted element lags a few ms behind the swap,
	// so it returns false right now (see renderHoverHandoff.ts). Instead, carry
	// the FACT forward: the previous instance recorded whether strips were
	// showing, at write-back trigger time; restore it here immediately by
	// re-dispatching mouseenter — the strip listeners recompute their positions
	// against the now-mounted, reliable layout.
	if (rootEl && takeHoverState(cacheKey)) {
		// The pointer was on the table, so its hover parts were already showing: they are drawn shown, not faded in,
		// until the browser has noticed the pointer for itself (see styles.css).
		const shell = rootEl.closest<HTMLElement>('.bt-render-root-shell');
		shell?.addClass('bt-hover-carried');
		// The hover listeners are the shell's (renderOverlays.ts); the event does not bubble up to it from the root.
		shell?.dispatchEvent(new MouseEvent('mouseenter'));
		// Self-correct the small case where the mouse genuinely DID leave during
		// the rebuild: one frame later (past the :hover recalc lag) re-check, and
		// undo the restore if it's truly not hovered and no menu is holding it open.
		// This is bounded and one-shot — the root's real mouseenter/mouseleave
		// listeners remain the final backstop.
		window.requestAnimationFrame(() => {
			// The shell, not the root: the view's own resize handles are outside the root, and a drag ends on one of them.
			if (shell?.isConnected && !shell.matches(':hover')) {
				shell?.removeClass('bt-hover-carried');
				shell?.dispatchEvent(new MouseEvent('mouseleave'));
				return;
			}
			// Kept past the frames in which the parts come to their places; after that a change of theirs may move as usual.
			window.setTimeout(() => shell?.removeClass('bt-hover-carried'), 300);
		});
	}

	// Bridge --bt-title-mb-pull from root to sibling titleEl.
	// CSS custom properties only inherit to descendants; a theme sets the variable
	// on root to express its intent (e.g. 0px = no pull-close with visible border),
	// and the renderer propagates it to the title after the atomic swap so that
	// getComputedStyle() can read the live stylesheet value (detached elements
	// don't resolve stylesheet-declared custom properties).
	const titleEl = container.querySelector<HTMLElement>('.bt-table-title');
	if (rootEl && titleEl) {
		const pull = getComputedStyle(rootEl).getPropertyValue('--bt-title-mb-pull').trim();
		if (pull) titleEl.style.setProperty('--bt-title-mb-pull', pull);
		else      titleEl.style.removeProperty('--bt-title-mb-pull');
	}
}
