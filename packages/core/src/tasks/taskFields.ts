/**
 * The columns a tasks table can show. A block names one in a column's `field`, and the format needs the table to give a
 * new column of that field its name and its alignment; what a task puts in the cell is for whoever draws the tasks.
 */

export interface TaskField {
	id: string;
	/** The column name a new column of this field starts with. */
	label: string;
	/** The Tasks sort line this field's column sorts by; absent when Tasks has none for it. */
	sort?: string;
	/** Text reads from the left; a mark or a date sits in the middle, the table's default. */
	align?: 'left';
}

/** In the order they are offered. */
export const TASK_FIELDS: readonly TaskField[] = [
	{ id: 'status', label: 'Status', sort: 'status' },
	{ id: 'body', label: 'Task', sort: 'description', align: 'left' },
	{ id: 'due', label: 'Due', sort: 'due' },
	{ id: 'scheduled', label: 'Scheduled', sort: 'scheduled' },
	{ id: 'start', label: 'Start', sort: 'start' },
	{ id: 'created', label: 'Created', sort: 'created' },
	{ id: 'done', label: 'Done', sort: 'done' },
	{ id: 'priority', label: 'Priority', sort: 'priority' },
	{ id: 'tags', label: 'Tags', sort: 'tag', align: 'left' },
	{ id: 'recurrence', label: 'Repeats', align: 'left' },
	{ id: 'file', label: 'File', sort: 'filename', align: 'left' },
	{ id: 'path', label: 'Path', sort: 'path', align: 'left' },
	{ id: 'heading', label: 'Heading', sort: 'heading', align: 'left' },
	{ id: 'description', label: 'Description', sort: 'description', align: 'left' },
];

/** The columns a new tasks table starts with. */
export const DEFAULT_TASK_FIELDS: readonly string[] = ['status', 'body', 'due', 'priority', 'tags', 'file'];

export const fieldById = (id: string): TaskField | undefined => TASK_FIELDS.find(f => f.id === id);
