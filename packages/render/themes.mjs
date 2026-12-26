// Built-in themes are `src/themes/<id>.css` with a `@theme-label-en` comment (and `@theme-label-<lang>` for other
// languages). This writes src/themes/generated.ts so the renderer knows them, and keeps their CSS at the end of
// styles.css, which is the one stylesheet a host loads.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SEPARATOR = '\n\n/* ── Built-in themes (auto-generated — do not edit below) ──── */\n';

export function generateThemes(packageDir) {
	const dir = join(packageDir, 'src/themes');
	const files = readdirSync(dir).filter(f => f.endsWith('.css')).sort();
	const css = files.map(f => readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n'));

	const themes = files.flatMap((file, i) => {
		const labels = {};
		for (const m of css[i].matchAll(/\/\*\s*@theme-label-([a-z]{2}):\s*(.+?)\s*\*\//g)) labels[m[1]] = m[2].trim();
		return labels.en ? [{ id: file.replace('.css', ''), labels }] : [];
	});
	const rows = themes.map(t => `\t{ id: ${JSON.stringify(t.id)}, labels: ${JSON.stringify(t.labels)} },`).join('\n');
	writeFileSync(join(dir, 'generated.ts'), `// Written by themes.mjs from the css files here; do not edit.
// To add a theme: create src/themes/<id>.css with an @theme-label-en comment
// (and optionally @theme-label-<lang> for other languages).

export interface ThemeMeta {
\tid: string;
\t/** Label per language code; \`en\` is always present and is the fallback. */
\tlabels: { en: string } & Record<string, string | undefined>;
}

export const BUILTIN_THEMES: readonly ThemeMeta[] = [
${rows}
] as const;

export const BUILTIN_THEME_IDS = BUILTIN_THEMES.map(t => t.id);
`);

	// Cut any block appended before, so repeated builds do not pile up rules that nothing can override.
	const sheet = join(packageDir, 'styles.css');
	const text = readFileSync(sheet, 'utf8').replace(/\r\n/g, '\n');
	const cut = text.indexOf(SEPARATOR);
	const next = (cut === -1 ? text : text.slice(0, cut)) + SEPARATOR + css.join('\n');
	if (next !== text) writeFileSync(sheet, next);
}
