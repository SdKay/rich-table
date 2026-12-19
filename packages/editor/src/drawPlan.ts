/**
 * What a block draws at this moment, decided from facts alone so it can be tested and so a host that is not Obsidian
 * decides the same. The body and the guide are separate because both can be drawn: a table with no columns is drawn and
 * then gets the guide a new sheet gets.
 */
export interface DrawPlan {
	/** `message`: the source explains in place of a table. `table`: the active table. `none`: no body. */
	body: 'message' | 'table' | 'none';
	/** `block`: the whole block is empty, so the kinds of table a source brings are offered too. `sheet`: a table with no columns, which can only be filled in. */
	guide: 'block' | 'sheet' | 'none';
}

export function planDrawing(facts: {
	/** The source gave a message to draw in place of the table. */
	message: boolean;
	/** The block has a table to show. */
	active: boolean;
	/** The block is empty as a whole. Its table is then only a stand-in default, never drawn as the block's content. */
	empty: boolean;
	/** The active table has no columns. */
	noColumns: boolean;
}): DrawPlan {
	const body = facts.message ? 'message' : facts.active && !facts.empty ? 'table' : 'none';
	const guide = facts.empty ? 'block' : facts.active && facts.noColumns ? 'sheet' : 'none';
	return { body, guide };
}
