import type { BlockLines, BlockNote } from '@sdkxyx/rich-table-core/internal';
import { blockLinesAfter } from '@sdkxyx/rich-table-core/internal';

/**
 * Writes the text of a block into its note, one write at a time and in the order they were asked for. Each write replaces
 * the whole block, so where the block is once the earlier ones are applied is known without asking the note, which has not
 * changed yet: asking it would give the block's old lines, and a write at those leaves the tail of the old block behind it.
 */
export class WriteQueue {
	// The writes so far as one chain, so that no two run at once.
	private chainOfWrites: Promise<void> = Promise.resolve();
	// The block's lines in the note as they will be once every write now in the chain has been applied. A write that is
	// still waiting has not changed the note, so a later one must not ask the note where the block is.
	private expectedLines: BlockLines | null = null;
	private pendingWrites = 0;
	// Bumped when a write fails: what the chain predicted after it is then void.
	private writeEpoch = 0;

	constructor(private readonly note: BlockNote) {}

	/**
	 * Writes `text` as the block's content, after every write already waiting. The lines are taken from the note only when
	 * nothing is waiting, and while the block's container is still on the page (it is rebuilt after a write). Rejects when
	 * the note could not be written.
	 */
	write(text: string): Promise<void> {
		const lines = this.pendingWrites > 0 ? this.expectedLines : this.note.where();
		if (!lines) return Promise.resolve();
		this.expectedLines = blockLinesAfter(lines, text);
		this.pendingWrites++;
		const epoch = this.writeEpoch;
		const write = async (): Promise<void> => {
			try {
				// A write before this one failed, so the lines predicted after it do not hold: ask the note.
				const at = epoch === this.writeEpoch ? lines : this.note.where();
				if (!at) return;
				await this.note.replace(at, text);
			} catch (err) {
				this.writeEpoch++;
				throw err;
			} finally {
				this.pendingWrites--;
			}
		};
		const done = this.chainOfWrites.then(write, write);
		this.chainOfWrites = done.catch(() => undefined);
		return done;
	}

	/** Runs `write` after every write already waiting, so a write to the note and one to a file never interleave. */
	chain(write: () => Promise<void>): Promise<void> {
		return (this.chainOfWrites = this.chainOfWrites.then(write, write));
	}
}
