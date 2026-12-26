/**
 * Editing for a page that uses `mountEmbeds`: the page passes `edit: editable({ onChange })`, and each block is held by
 * a `BlockController` whose note is the block's text. The page is given the whole new text after each change.
 */
import { forgetRebuild, injectSaved, type Editing } from '@sdkxyx/rich-table-render/internal';
import type { BlockNote } from '@sdkxyx/rich-table-core/internal';
import { BlockController, type BlockControllerOptions } from './blockController';

export interface EditableOptions extends Omit<BlockControllerOptions, 'note' | 'source' | 'sourcePath' | 'cacheKey' | 'container' | 'host' | 'redraw' | 'messages'> {
	/**
	 * Called after each change with the block's new text, what goes between its fences. `index` is the block's place among
	 * the note's blocks, as the page wrote it in the placeholder (`placeholderHtml(source, index)`). If it throws or its
	 * promise rejects, the change is undone on screen and the block is drawn as it was.
	 */
	onChange(text: string, context: { index: number | undefined }): void | Promise<void>;
}

let mounted = 0;

export function editable({ onChange, ...options }: EditableOptions): Editing {
	return {
		async mount(element, source, { host, sourcePath, index, messages }) {
			// One key for as long as the block is mounted: what a drawing hands to the next is left under it.
			const cacheKey = `editable-${++mounted}`;
			let text = source;
			let controller: BlockController | null = null;
			let ended = false;
			const note: BlockNote = {
				path: sourcePath,
				// The block is the whole of this note, fences and all.
				where: () => ({ lineStart: 0, lineEnd: text.replace(/\n$/, '').split('\n').length + 1 }),
				replace: async (_lines, next) => {
					if (ended) return 'gone';
					try {
						await onChange(next, { index });
						text = next;
					} catch (err) {
						console.error('Rich Table: the page could not take a change; the table is drawn as it was.', err);
						await draw();
						throw err;
					}
					await draw();
					return 'written';
				},
			};
			// A write draws the block again from its new text, as a note app does when the note changes.
			const draw = async () => {
				if (ended) return;
				controller?.dispose();
				element.replaceChildren();
				const next = controller = new BlockController({
					...options, note, source: text, sourcePath, cacheKey, host, messages, container: () => element,
				});
				injectSaved(element, cacheKey);
				await next.render();
			};
			await draw();
			return {
				element,
				end: () => { ended = true; controller?.dispose(); forgetRebuild(cacheKey); },
				failed: false,
			};
		},
	};
}
