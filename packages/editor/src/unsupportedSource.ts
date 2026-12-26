/**
 * What stands for the source of a block whose rows are elsewhere when the host brings none for it: an .xlsx file or a
 * query it cannot read. The format forbids drawing such a block as an empty table, and writing to it would replace what
 * it points at, so it is shown as a note with its text and takes no operation.
 */
import { addBlockBanner, rowsAreInTheNote, t, type Host } from '@sdkxyx/rich-table-render/internal';
import type { SourceKind } from './blockSource';

export function unsupportedSourceKind(host: Host, source: string): SourceKind {
	return {
		matches: (model) => !rowsAreInTheNote(model),
		create: () => ({
			load: async (parsed) => ({
				kind: 'message', parsed,
				render: (el) => { addBlockBanner(el, host, 'file-question', t('embedExternalSource'), { source }); },
			}),
			locked: () => false,
			scenario: () => 'locked',
			accepts: () => false,
			route: () => true,
			actions: () => [],
			exportable: false,
			dispose: () => {},
		}),
	};
}
