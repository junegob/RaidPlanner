/** What a leader can let a player do. The database checks the same list. */
export const PERMISSIONS = [
	{ id: 'lineup', name: 'Manage lineup', text: 'Confirm raids, lock jobs' },
	{ id: 'calendar', name: 'Manage calendar', text: 'Cancel or move a date' },
	{ id: 'notices', name: 'Post notices', text: 'Write, pin and delete' },
	{ id: 'strats', name: 'Edit strats', text: 'Add, order and delete links' }
] as const;
export type Permission = (typeof PERMISSIONS)[number]['id'];
export const isPermission = (id: string): id is Permission => PERMISSIONS.some((p) => p.id === id);
