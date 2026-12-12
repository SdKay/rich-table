/**
 * The theme of a page that sets none of Obsidian's variables and none of its own: only the colours and the font of its
 * text, which every page has. The table, the menu and the notice take their ground, text and lines from these, so a dark
 * page gets a dark table without the host naming a variable.
 *
 * It reads the page once, when called: a page whose theme changes calls it again. The sheet it makes is a constructed
 * stylesheet, not a `<style>` element, which a strict content security policy lets through. What it reads is a fallback:
 * its rule has no specificity (`:where()`), so a host's own rule on the same elements wins over it, whichever comes first.
 * It wins over the package's defaults (themeDefaults.css, which have none either) because a constructed sheet is applied
 * after the page's own sheets, and it is put first among the constructed ones so that a host's own come after it.
 */

const SELECTOR = ':where(.rich-table-embed, .bt-cell-panel, .bt-host-notice)';

export interface ThemeFromPageOptions {
	/** The element whose text colour and font the table follows; the page's body by default. */
	source?: Element;
}

const installed = new WeakMap<Document, CSSStyleSheet>();

const isClear = (colour: string): boolean => colour === 'transparent' || /^rgba\(.*,\s*0\)$/.test(colour);

/** The nearest ground at or above `el`; null when every one is clear. */
function groundOf(el: Element): string | null {
	const win = el.ownerDocument.defaultView;
	for (let node: Element | null = el; node && win; node = node.parentElement) {
		const colour = win.getComputedStyle(node).backgroundColor;
		if (!isClear(colour)) return colour;
	}
	return null;
}

/** Makes the page's colours the table's. Returns what takes the sheet away again. */
export function installThemeFromPage(doc: Document = document, options: ThemeFromPageOptions = {}): () => void {
	const win = doc.defaultView;
	const source = options.source ?? doc.body;
	if (!win || !source) return () => { /* no page to read */ };
	const previous = installed.get(doc);
	if (previous) doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(s => s !== previous);

	const style = win.getComputedStyle(source);
	const text = style.color;
	const ground = groundOf(source) ?? groundOf(doc.documentElement);
	const rules: string[] = [`--text-normal: ${text};`, `--font-text: ${style.fontFamily};`];
	if (ground) {
		// Lines and tints are the text mixed into the ground: they sit between the two on a light page and a dark one alike.
		const mix = (share: number) => `color-mix(in srgb, ${text} ${share}%, ${ground})`;
		rules.push(
			`--background-primary: ${ground};`,
			`--background-secondary: ${mix(6)};`,
			`--background-modifier-border: ${mix(22)};`,
			`--background-modifier-hover: ${mix(10)};`,
			`--text-muted: ${mix(68)};`,
			`--text-faint: ${mix(48)};`,
		);
	} else {
		rules.push(`--text-muted: color-mix(in srgb, ${text} 68%, transparent);`, `--text-faint: color-mix(in srgb, ${text} 48%, transparent);`);
	}
	const sheet = new win.CSSStyleSheet();
	sheet.replaceSync(`${SELECTOR} { ${rules.join(' ')} }`);
	installed.set(doc, sheet);
	// First among the constructed sheets, so one the host adds, before or after, comes later and wins when both say the same.
	doc.adoptedStyleSheets = [sheet, ...doc.adoptedStyleSheets];

	return () => {
		doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter(s => s !== sheet);
		if (installed.get(doc) === sheet) installed.delete(doc);
	};
}
