export type Role = 'tank' | 'healer' | 'melee' | 'ranged' | 'caster';

/** To support a new job, add it here. Nothing else lists jobs by name. */
export const JOBS = [
	{ id: 'PLD', name: 'Paladin', role: 'tank' },
	{ id: 'WAR', name: 'Warrior', role: 'tank' },
	{ id: 'DRK', name: 'Dark Knight', role: 'tank' },
	{ id: 'GNB', name: 'Gunbreaker', role: 'tank' },
	{ id: 'WHM', name: 'White Mage', role: 'healer' },
	{ id: 'SCH', name: 'Scholar', role: 'healer' },
	{ id: 'AST', name: 'Astrologian', role: 'healer' },
	{ id: 'SGE', name: 'Sage', role: 'healer' },
	{ id: 'MNK', name: 'Monk', role: 'melee' },
	{ id: 'DRG', name: 'Dragoon', role: 'melee' },
	{ id: 'NIN', name: 'Ninja', role: 'melee' },
	{ id: 'SAM', name: 'Samurai', role: 'melee' },
	{ id: 'RPR', name: 'Reaper', role: 'melee' },
	{ id: 'VPR', name: 'Viper', role: 'melee' },
	{ id: 'BRD', name: 'Bard', role: 'ranged' },
	{ id: 'MCH', name: 'Machinist', role: 'ranged' },
	{ id: 'DNC', name: 'Dancer', role: 'ranged' },
	{ id: 'BLM', name: 'Black Mage', role: 'caster' },
	{ id: 'SMN', name: 'Summoner', role: 'caster' },
	{ id: 'RDM', name: 'Red Mage', role: 'caster' },
	{ id: 'PCT', name: 'Pictomancer', role: 'caster' }
] as const satisfies readonly { id: string; name: string; role: Role }[];

export const ROLES: { id: Role; name: string }[] = [
	{ id: 'tank', name: 'Tank' },
	{ id: 'healer', name: 'Healer' },
	{ id: 'melee', name: 'Melee' },
	{ id: 'ranged', name: 'Physical ranged' },
	{ id: 'caster', name: 'Caster' }
];

const byId = new Map<string, { id: string; name: string; role: Role }>(JOBS.map((j) => [j.id, j]));

export const isJob = (id: string) => byId.has(id);
export const jobName = (id: string) => byId.get(id)?.name ?? id;
export const jobRole = (id: string): Role => {
	const job = byId.get(id);
	if (!job) throw new Error(`Unknown job: ${id}`);
	return job.role;
};
export const roleName = (role: Role) => ROLES.find((r) => r.id === role)!.name;
