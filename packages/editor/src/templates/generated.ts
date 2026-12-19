// Written by templates.mjs from the yaml files here; do not edit.
import demo_en from './demo-en.yaml';
import demo_zh from './demo-zh.yaml';

export interface TemplateMeta {
	id: string;
	/** Button label per language code; `en` is always present and is the fallback. */
	labels: { en: string } & Record<string, string | undefined>;
	/** YAML source per language code; `en` is always present and is the fallback. */
	content: { en: string } & Record<string, string | undefined>;
}

export const BUILTIN_TEMPLATES: readonly TemplateMeta[] = [
	{ id: "demo", labels: {"en":"Rich Table Demo","zh":"Rich Table 示例"}, content: { en: demo_en, zh: demo_zh } },
] as const;
