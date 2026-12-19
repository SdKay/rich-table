import type { BlockSource, SourceHost, SourceKind } from './blockSource';
import type { TableModelV2 } from '@sdkxyx/rich-table-core/internal';

/**
 * Holds the source of a block whose rows come from elsewhere. A block names its kind in its own fields, `xlsxSource`
 * before `tasks`, as a block is one kind of table. The source is kept while the kind stays the same, so what it watches (a
 * file, the vault's tasks) carries on from one draw to the next.
 */
export class SourceHolder {
	private source: BlockSource | null = null;
	private held: SourceKind | null = null;

	/** `kinds` in the order a block is matched against them; `host` is what each source made may ask of the block. */
	constructor(readonly kinds: readonly SourceKind[], private readonly host: SourceHost) {}

	/** The source for a block of this kind, the one already held when the kind is unchanged; null for a block in the note. */
	forModel(model: TableModelV2 | null): BlockSource | null {
		const kind = model ? this.kinds.find(k => k.matches(model)) ?? null : null;
		if (kind && kind === this.held) return this.source;
		this.source?.dispose();
		this.source = kind?.create(this.host) ?? null;
		this.held = kind;
		return this.source;
	}

	/** The source now held, or null. */
	get current(): BlockSource | null {
		return this.source;
	}

	/** Lets go of the source. A later draw makes a new one. */
	dispose(): void {
		this.source?.dispose();
		this.source = null;
		this.held = null;
	}
}
