/**
 * What a status bar too narrow for all of its controls puts away, so that a narrow view can be as narrow as it was
 * asked to be: first the zoom slider, then the row/column totals. The sheet tabs, the zoom buttons and the scrollbar
 * stay; the narrowest view is the width those need.
 */
const SCROLL_MIN = 76;
/** Below this the tab strip scrolls inside itself. */
const TABS_MIN = 100;
const DIVIDER = 6;
/** What a bar without a scrollbar pads itself with, both ends together. */
const ENDS_PAD = 8;

export interface StatusBarParts { tabs: number; stats: number; zoom: number; slider: number; scroll: number }

/** The controls' natural widths, whatever is put away at the moment. */
export function measureStatusBar(bar: HTMLElement): StatusBarParts {
	const fit = bar.getAttribute('data-bt-fit');
	bar.removeAttribute('data-bt-fit');
	const tabs = bar.querySelector<HTMLElement>(':scope > .bt-status-tabs');
	bar.addClass('bt-measure-natural');
	tabs?.addClass('bt-measure-natural');
	const width = (sel: string) => bar.querySelector<HTMLElement>(sel)?.getBoundingClientRect().width ?? 0;
	const slider = bar.querySelector<HTMLElement>('.bt-status-zoom-slider');
	const zoom = bar.querySelector<HTMLElement>(':scope > .bt-status-zoom');
	const gap = slider && zoom ? parseFloat(bar.ownerDocument.defaultView?.getComputedStyle(zoom).columnGap ?? '') || 0 : 0;
	const parts = {
		scroll: width(':scope > .bt-status-scroll'),
		tabs: width(':scope > .bt-status-tabs'), stats: width(':scope > .bt-status-stats'),
		zoom: width(':scope > .bt-status-zoom'), slider: slider ? width('.bt-status-zoom-slider') + gap : 0,
	};
	bar.removeClass('bt-measure-natural');
	tabs?.removeClass('bt-measure-natural');
	if (fit !== null) bar.setAttribute('data-bt-fit', fit);
	return parts;
}

/** The narrowest the bar can be. The scrollbar takes room only when there is something to scroll. */
export function minStatusBarWidth(p: StatusBarParts, scrolls: boolean): number {
	return Math.ceil(Math.min(p.tabs, TABS_MIN) + p.zoom - p.slider + (scrolls ? SCROLL_MIN : ENDS_PAD));
}

/** The bar with all of its controls at their own widths. */
function fullStatusBarWidth(p: StatusBarParts, scrolls: boolean): number {
	return p.tabs + p.stats + 1 + p.zoom + (scrolls ? DIVIDER + p.scroll : ENDS_PAD);
}

/** What the view is held open to: all of the bar, unless a narrower view was asked for. */
export function heldStatusBarWidth(p: StatusBarParts, asked: boolean, scrolls: boolean): number {
	return asked ? minStatusBarWidth(p, scrolls) : Math.ceil(fullStatusBarWidth(p, scrolls));
}

/** Level 1 puts away the zoom slider, level 2 the totals as well. */
export function fitStatusBar(bar: HTMLElement, p: StatusBarParts, width: number, scrolls: boolean): void {
	// The scrollbar gives up its width down to its shortest before anything is put away.
	const full = fullStatusBarWidth({ ...p, scroll: SCROLL_MIN }, scrolls);
	const level = width >= full - 0.5 ? 0 : width >= full - p.slider - 0.5 ? 1 : 2;
	if (level) bar.setAttribute('data-bt-fit', String(level));
	else bar.removeAttribute('data-bt-fit');
}
