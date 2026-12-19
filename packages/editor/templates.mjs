// Writes src/templates/generated.ts from the `<id>-<lang>.yaml` files beside it. `<id>-en.yaml` is required and is the
// fallback; each file's `title:` is the button label.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function title(yaml, fallback) {
	const m = yaml.match(/^title:\s*(.+)$/m);
	return m ? m[1].trim().replace(/^["']|["']$/g, '') : fallback;
}

export function generateTemplates(dir) {
	const byId = new Map();
	for (const file of readdirSync(dir).sort()) {
		const m = file.match(/^(.+)-([a-z]{2})\.yaml$/);
		if (!m) continue;
		if (!byId.has(m[1])) byId.set(m[1], []);
		byId.get(m[1]).push(m[2]);
	}
	for (const [id, langs] of byId) {
		if (!langs.includes('en')) throw new Error(`template "${id}" needs ${id}-en.yaml`);
	}
	// "demo" first (the default choice), the rest by name.
	const ids = [...byId.keys()].sort((a, b) => (a === 'demo' ? -1 : b === 'demo' ? 1 : a.localeCompare(b)));
	const ident = (id, lang) => `${id.replace(/-/g, '_')}_${lang}`;
	const imports = ids.flatMap(id => byId.get(id).map(lang => `import ${ident(id, lang)} from './${id}-${lang}.yaml';`)).join('\n');
	const rows = ids.map(id => {
		const labels = Object.fromEntries(byId.get(id).map(lang => [lang, title(readFileSync(join(dir, `${id}-${lang}.yaml`), 'utf8'), id)]));
		const content = byId.get(id).map(lang => `${lang}: ${ident(id, lang)}`).join(', ');
		return `\t{ id: ${JSON.stringify(id)}, labels: ${JSON.stringify(labels)}, content: { ${content} } },`;
	}).join('\n');
	writeFileSync(join(dir, 'generated.ts'), `// Written by templates.mjs from the yaml files here; do not edit.
${imports}

export interface TemplateMeta {
\tid: string;
\t/** Button label per language code; \`en\` is always present and is the fallback. */
\tlabels: { en: string } & Record<string, string | undefined>;
\t/** YAML source per language code; \`en\` is always present and is the fallback. */
\tcontent: { en: string } & Record<string, string | undefined>;
}

export const BUILTIN_TEMPLATES: readonly TemplateMeta[] = [
${rows}
] as const;
`);
}
