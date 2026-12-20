/**
 * The files a host lets a table read its rows from. Only `read` is required: without `write` the table is shown and not
 * edited, and each other member adds what it names. A file is named by whatever string the host's `resolve` gives.
 */
export interface XlsxFiles {
	/** The file a block's `xlsxSource.path` names, seen from the note at `notePath`; null when there is none. Without it the path is the file. */
	resolve?(path: string, notePath: string): string | null | Promise<string | null>;
	read(file: string): Promise<ArrayBuffer>;
	write?(file: string, bytes: ArrayBuffer): Promise<void>;
	/** Tells of every change, deletion and rename of the file until the returned function is called. */
	watch?(file: string, on: XlsxFileEvents): () => void;
	/** Hands the file to the program that opens it outside this one. */
	open?(file: string): void;
	/** Lets the user choose a file, and gives `choose` the path to write into the block. */
	pick?(choose: (path: string) => void): void;
}

export interface XlsxFileEvents {
	/** The file changed or was deleted. */
	onChange(): void;
	/** The file is now at `file`. */
	onRename(file: string): void;
}
