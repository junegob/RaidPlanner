import type { Drop, Gear } from '../loot.ts';
import { Core, GREED_DATA } from '../greed-sheet/rules.js';

// Greed Sheet's own code does the work here. See scripts/copy-greed-sheet.js.
interface Need { have: number }
interface State { jobs: { id: string; on: boolean; gear: Record<string, string> }[] }
interface Plan { fights: { drops: { id: string; list: Need[]; material?: boolean }[] }[] }
const store = Core.createStore(GREED_DATA);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- generated, and different for every tier
const tier = (GREED_DATA.tiers as Record<string, any>)[GREED_DATA.current];
const core = store.cores[GREED_DATA.current];

export const TIER: string = tier.tier.name;
/** What each fight of the current tier drops. */
export const FIGHTS: { name: string; drops: Drop[] }[] = tier.fights.map((f: { name: string }, i: number) => ({
	name: f.name,
	drops: [
		...tier.slots.filter((s: { fight: number }) => s.fight === i).map((s: { id: string; name: string }) => ({ id: s.id, name: s.name, icon: s.id })),
		...(Object.entries(tier.materials) as [string, { fight: number; short: string; icon: number }][]).filter(([, m]) => m.fight === i).map(([id, m]) => ({ id, name: m.short, icon: String(m.icon) }))
	]
}));

/** Whether Greed Sheet itself would accept this save. */
export function isSheet(sheet: unknown) {
	try {
		store.read(sheet);
		return true;
	} catch {
		return false;
	}
}

/** What a player still needs for one job, or null when they have chosen no gear for it. */
export function readGear(sheet: unknown, jobId: string): Gear | null {
	let state: State;
	try {
		state = store.open(store.show(store.read(sheet), GREED_DATA.current));
	} catch {
		return null;
	}
	const job = state.jobs.find((j) => j.id === jobId);
	if (!job || !Object.keys(job.gear).length) return null;
	const only = { ...state, jobs: [{ ...job, on: true }] };
	const pieces: { source: string; have: number; done: boolean }[] = core.pieces(only, job);
	const gear: Gear = { ...(({ done, total }) => ({ done, total }))(core.progress(only, job)), got: pieces.filter((p) => p.done && p.source !== 'base').length, needs: {} };
	for (const fight of (core.plan(only) as Plan).fights) for (const { id, list, material } of fight.drops) {
		if (list.length) gear.needs[id] = { count: list.length, now: !material || list.some((n) => n.have > 0) };
	}
	return gear;
}
