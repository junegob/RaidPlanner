import { jobRole, type Role } from './jobs.ts';

/** `even`: whoever has the least comes first. `order`: the leader's order. */
export type LootRule = 'even' | 'order';
/** What one player still needs, worked out from their Greed Sheet. */
export interface Gear {
	done: number;
	total: number;
	/** Raid pieces they have, and tomestone pieces they upgraded. */
	got: number;
	/** By drop, how many they need, and whether they can use one today. */
	needs: Record<string, { count: number; now: boolean }>;
}
export interface LootPlayer { id: string; name: string; job: string; gear: Gear | null }
export interface Drop { id: string; name: string; icon: string }

const DAMAGE_FIRST: Role[] = ['melee', 'ranged', 'caster', 'tank', 'healer'];

/** Players the leader has not placed yet come last, damage dealers first. */
export const inLootOrder = <T extends { job: string; position: number | null }>(players: T[]): T[] =>
	[...players].sort((a, b) => (a.position ?? 1e6) - (b.position ?? 1e6) || DAMAGE_FIRST.indexOf(jobRole(a.job)) - DAMAGE_FIRST.indexOf(jobRole(b.job)));

/** Who gets a drop, best first. `players` is in the leader's order. A material is worth most to someone who can use it today. */
export function whoGets(drop: string, players: LootPlayer[], rule: LootRule) {
	const rows = players.flatMap((p) => (p.gear?.needs[drop] ? [{ id: p.id, name: p.name, job: p.job, got: p.gear.got, ...p.gear.needs[drop] }] : []));
	return rows.sort((a, b) => Number(b.now) - Number(a.now) || (rule === 'even' ? a.got - b.got : 0));
}
