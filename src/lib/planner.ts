import { jobRole, type Role } from './jobs.ts';
import { STEP, WEEK_MINUTES, isFree, nextMonday, occurrence, offsetAt } from './time.ts';

export type GroupSize = 4 | 8;
export interface Player {
	id: string;
	name: string;
	timezone: string;
	/** Best job first. */
	jobs: string[];
	/** 336 characters, one 0/1 per half hour from Monday 00:00 in the player's zone. */
	free: string;
	lockedJob: string | null;
	alwaysIn: boolean;
}
export interface Pick { playerId: string; job: string }
export interface Lineup {
	picks: Pick[];
	/** How many DPS places differ from the standard split. */
	broken: number;
	duplicates: string[];
	missedAlwaysIn: number;
	cost: number;
}
export interface Raid { day: number; start: number; minutes: number; picks: Pick[] }
export interface Option extends Lineup {
	/** Minute of the week in the group's zone. */
	start: number;
	/** The same people are free for any start between these two. */
	earliest: number;
	latest: number;
	instant: number;
	subs: string[];
	away: string[];
	/** More than the group's minimum. */
	optional: boolean;
}
export interface NearMiss { start: number; instant: number; missing: string[]; away: string[] }
export interface Plan { suggested: Option[]; others: Option[]; nearMisses: NearMiss[] }

export const maxPlayers = (size: GroupSize) => (size === 8 ? 16 : 12);

const ROLE_ORDER: Role[] = ['tank', 'healer', 'melee', 'ranged', 'caster'];
type Split = { counts: number[]; broken: number };

function splitsFor(size: GroupSize): Split[] {
	const support = size === 8 ? 2 : 1;
	const dps = size === 8 ? 4 : 2;
	const splits: Split[] = [];
	for (let melee = 0; melee <= dps; melee++) {
		for (let ranged = 0; melee + ranged <= dps; ranged++) {
			const caster = dps - melee - ranged;
			const broken =
				size === 8
					? (Math.abs(melee - 2) + Math.abs(ranged - 1) + Math.abs(caster - 1)) / 2
					: Math.max(melee, ranged, caster) - 1;
			splits.push({ counts: [support, support, melee, ranged, caster], broken });
		}
	}
	return splits.sort((a, b) => a.broken - b.broken);
}
const SPLITS = { 4: splitsFor(4), 8: splitsFor(8) };

// Each rule outweighs everything below it.
const ALWAYS_IN = 1e7;
const DUPLICATE = 1e5;
const JOB_RANK = 10; // times the square of the rank, so nobody gets stuck on a last choice
const ALREADY_PLAYED = 15;

type Candidate = { job: string; cost: number };
type Subset = { mask: number; cost: number; jobs: string[] };

function candidates(p: Player, role: Role): Candidate[] {
	if (p.lockedJob) return jobRole(p.lockedJob) === role ? [{ job: p.lockedJob, cost: 0 }] : [];
	return p.jobs
		.map((job, rank) => ({ job, cost: JOB_RANK * rank * rank }))
		.filter((c) => jobRole(c.job) === role);
}

/** The best jobs for every possible set of `count` players in one role. */
function roleSubsets(byPlayer: Candidate[][], extra: number[], count: number): Subset[] {
	const best = new Map<number, Subset>();
	const jobs: string[] = [];
	const visit = (from: number, mask: number, cost: number) => {
		if (jobs.length === count) {
			const known = best.get(mask);
			if (!known || cost < known.cost) best.set(mask, { mask, cost, jobs: [...jobs] });
			return;
		}
		for (let i = from; i < byPlayer.length; i++) {
			// With `count` places, nobody ever needs more than their first `count` jobs.
			const top = Math.min(count, byPlayer[i].length);
			for (let c = 0; c < top; c++) {
				const { job, cost: jobCost } = byPlayer[i][c];
				const duplicate = jobs.includes(job) ? DUPLICATE : 0;
				jobs.push(job);
				visit(i + 1, mask | (1 << i), cost + jobCost + extra[i] + duplicate);
				jobs.pop();
			}
		}
	};
	visit(0, 0, 0);
	return [...best.values()];
}

/** The best lineup from these players, or null if they cannot fill a party. */
export function solve(players: Player[], size: GroupSize, played = new Map<string, number>()): Lineup | null {
	const n = players.length;
	if (n < size) return null;
	const byRole = ROLE_ORDER.map((role) => players.map((p) => candidates(p, role)));
	const extra = players.map(
		(p) => (p.alwaysIn ? -ALWAYS_IN : 0) + ALREADY_PLAYED * (played.get(p.id) ?? 0)
	);
	const alwaysIn = players.filter((p) => p.alwaysIn).length;
	const subsetCache = new Map<string, Subset[]>();
	const subsets = (role: number, count: number) => {
		const key = `${role}:${count}`;
		let s = subsetCache.get(key);
		if (!s) subsetCache.set(key, (s = roleSubsets(byRole[role], extra, count)));
		return s;
	};

	let best: Lineup | null = null;
	for (const { counts, broken } of SPLITS[size]) {
		if (best && (broken > best.broken && best.missedAlwaysIn === 0)) break;
		if (counts.some((c, r) => byRole[r].filter((x) => x.length).length < c)) continue;

		type Layer = { from: Int32Array; subset: Map<number, Subset> };
		let costs = new Float64Array(1 << n).fill(Infinity);
		costs[0] = 0;
		let masks = [0];
		const layers: Layer[] = [];
		for (let r = 0; r < ROLE_ORDER.length && masks.length; r++) {
			if (!counts[r]) continue;
			const options = subsets(r, counts[r]);
			const next = new Float64Array(1 << n).fill(Infinity);
			const from = new Int32Array(1 << n);
			const nextMasks: number[] = [];
			for (const mask of masks) {
				const base = costs[mask];
				for (const o of options) {
					if (mask & o.mask) continue;
					const merged = mask | o.mask;
					const cost = base + o.cost;
					if (cost < next[merged]) {
						if (next[merged] === Infinity) nextMasks.push(merged);
						next[merged] = cost;
						from[merged] = o.mask;
					}
				}
			}
			layers.push({ from, subset: new Map(options.map((o) => [o.mask, o])) });
			costs = next;
			masks = nextMasks;
		}
		if (!masks.length) continue;

		let end = masks[0];
		for (const mask of masks) if (costs[mask] < costs[end]) end = mask;
		const picks: Pick[] = [];
		let mask = end;
		for (const layer of layers.reverse()) {
			const chosen = layer.subset.get(layer.from[mask])!;
			let j = 0;
			const part: Pick[] = [];
			for (let i = 0; i < n; i++) {
				if (chosen.mask & (1 << i)) part.push({ playerId: players[i].id, job: chosen.jobs[j++] });
			}
			picks.unshift(...part);
			mask ^= chosen.mask;
		}
		const inParty = new Set(picks.map((p) => p.playerId));
		const missedAlwaysIn = players.filter((p) => p.alwaysIn && !inParty.has(p.id)).length;
		const lineup: Lineup = {
			picks,
			broken,
			duplicates: duplicateJobs(picks),
			missedAlwaysIn,
			cost: costs[end] + ALWAYS_IN * (alwaysIn - missedAlwaysIn)
		};
		if (!best || compareLineups(lineup, best) < 0) best = lineup;
	}
	return best;
}

const duplicateJobs = (picks: Pick[]) => [
	...new Set(picks.map((p) => p.job).filter((job, i, all) => all.indexOf(job) !== i))
];

const compareLineups = (a: Lineup, b: Lineup) =>
	a.missedAlwaysIn - b.missedAlwaysIn || a.broken - b.broken || a.cost - b.cost;

/** Names the places that stay empty when as many people as possible play. */
export function missingRoles(players: Player[], size: GroupSize): string[] {
	const support = size === 8 ? 2 : 1;
	const places = [
		...Array(support).fill('tank'),
		...Array(support).fill('healer'),
		...Array(size - 2 * support).fill('DPS')
	] as string[];
	const fits = (p: Player, place: string) =>
		(p.lockedJob ? [p.lockedJob] : p.jobs).some((j) => {
			const role = jobRole(j);
			return place === 'DPS' ? role !== 'tank' && role !== 'healer' : role === place;
		});
	const placeOf = new Map<number, number>();
	const fill = (place: number, seen: Set<number>): boolean => {
		for (let i = 0; i < players.length; i++) {
			if (seen.has(i) || !fits(players[i], places[place])) continue;
			seen.add(i);
			const current = placeOf.get(i);
			if (current === undefined || fill(current, seen)) {
				placeOf.set(i, place);
				return true;
			}
		}
		return false;
	};
	return places.filter((_, place) => !fill(place, new Set()));
}

export function overlaps(a: { start: number; minutes: number }, b: { start: number; minutes: number }) {
	const gap = (((b.start - a.start) % WEEK_MINUTES) + WEEK_MINUTES) % WEEK_MINUTES;
	return gap < a.minutes || WEEK_MINUTES - gap < b.minutes;
}

const EVENING = 18 * 60;
const pause = () => new Promise<void>((done) => setTimeout(done, 0));

export interface PlanInput {
	size: GroupSize;
	minutes: number;
	perWeekMin: number;
	perWeekMax: number;
	timezone: string;
	players: Player[];
	confirmed: { start: number; minutes: number; picks: Pick[] }[];
	now: number;
}

/** Suggests raids for a typical week. Next week is used to compare time zones. */
export async function planWeek(input: PlanInput): Promise<Plan> {
	const { size, minutes, perWeekMin, perWeekMax, timezone, players, confirmed, now } = input;
	const monday = nextMonday(now, timezone);

	type Run = { mask: number; earliest: number; latest: number };
	const runs: Run[] = [];
	// Everyone's availability per quarter hour, so that windows are cheap to test.
	const quarter = 15;
	const first = occurrence(monday, 0, timezone);
	const total = (WEEK_MINUTES + minutes + 240) / quarter;
	const busyUntilNext = players.map((p) => {
		const next = new Int32Array(total + 1).fill(total);
		for (let q = total - 1; q >= 0; q--) {
			next[q] = isFree(p.free, p.timezone, first + q * quarter * 60_000, quarter) ? next[q + 1] : q;
		}
		return next;
	});
	for (let start = 0; start < WEEK_MINUTES; start += STEP) {
		if (confirmed.some((c) => overlaps(c, { start, minutes }))) continue;
		const q = Math.round((occurrence(monday, start, timezone) - first) / (quarter * 60_000));
		let mask = 0;
		players.forEach((_, i) => {
			if (busyUntilNext[i][q] >= q + minutes / quarter) mask |= 1 << i;
		});
		if (!mask) continue;
		const last = runs.at(-1);
		const sameDay = last && Math.floor(last.earliest / 1440) === Math.floor(start / 1440);
		if (last && sameDay && last.mask === mask && last.latest === start - STEP) last.latest = start;
		else runs.push({ mask, earliest: start, latest: start });
	}

	const present = (mask: number) => players.filter((_, i) => mask & (1 << i));
	const absent = (mask: number) => players.filter((_, i) => !(mask & (1 << i))).map((p) => p.id);
	const startOf = (r: Run) =>
		r.earliest % 1440 < EVENING
			? Math.min(r.latest, r.earliest - (r.earliest % 1440) + EVENING)
			: r.earliest; // the first start from 18:00 on, or the last one before it

	const solved = new Map<number, Lineup | null>();
	let resumed = performance.now();
	for (const { mask } of runs) {
		if (solved.has(mask)) continue;
		solved.set(mask, solve(present(mask), size));
		if (performance.now() - resumed > 20) {
			await pause(); // let other visitors' requests through
			resumed = performance.now();
		}
	}

	const toOption = (run: Run, lineup: Lineup): Option => {
		const start = startOf(run);
		const inParty = new Set(lineup.picks.map((p) => p.playerId));
		return {
			...lineup,
			start,
			earliest: run.earliest,
			latest: run.latest,
			instant: occurrence(monday, start, timezone),
			subs: present(run.mask).filter((p) => !inParty.has(p.id)).map((p) => p.id),
			away: absent(run.mask),
			optional: false
		};
	};
	const ranked = runs
		.flatMap((run) => {
			const lineup = solved.get(run.mask);
			return lineup ? [{ run, option: toOption(run, lineup) }] : [];
		})
		.sort(
			(a, b) =>
				compareLineups(a.option, b.option) ||
				b.option.latest - b.option.earliest - (a.option.latest - a.option.earliest) ||
				a.option.start - b.option.start
		);

	const played = new Map<string, number>();
	const count = (picks: Pick[]) =>
		picks.forEach((p) => played.set(p.playerId, (played.get(p.playerId) ?? 0) + 1));
	confirmed.forEach((c) => count(c.picks));

	const taken = confirmed.map((c) => ({ start: c.start, minutes: c.minutes }));
	const usedDays = new Set(taken.map((t) => Math.floor(t.start / 1440)));
	const suggested: Option[] = [];
	const usedRuns = new Set<Run>();
	/** The part of a run that does not touch raids already chosen, closest to the preferred start. */
	const openPart = (run: Run): Run | null => {
		const isOpen = (start: number) => !taken.some((t) => overlaps(t, { start, minutes }));
		const wanted = startOf(run);
		let start = -1;
		for (let s = run.earliest; s <= run.latest; s += STEP) {
			if (isOpen(s) && (start < 0 || Math.abs(s - wanted) < Math.abs(start - wanted))) start = s;
		}
		if (start < 0) return null;
		let earliest = start;
		let latest = start;
		while (earliest > run.earliest && isOpen(earliest - STEP)) earliest -= STEP;
		while (latest < run.latest && isOpen(latest + STEP)) latest += STEP;
		return { mask: run.mask, earliest, latest };
	};
	while (confirmed.length + suggested.length < perWeekMax) {
		const optional = confirmed.length + suggested.length >= perWeekMin;
		const clean = (l: Lineup) => !l.broken && !l.duplicates.length && !l.missedAlwaysIn;
		// Extra raids are only worth suggesting with a proper party.
		const open = ranked.filter(({ run, option }) => (!optional || clean(option)) && openPart(run));
		const next =
			open.find(({ option }) => !usedDays.has(Math.floor(option.start / 1440))) ?? open[0];
		if (!next) break;
		usedRuns.add(next.run);
		const run = openPart(next.run)!;
		const option = toOption(run, solve(present(run.mask), size, played)!);
		option.optional = optional;
		suggested.push(option);
		count(option.picks);
		taken.push({ start: option.start, minutes });
		usedDays.add(Math.floor(option.start / 1440));
	}
	suggested.sort((a, b) => a.start - b.start);

	const perDay = new Map<number, number>();
	const others = ranked
		.filter((r) => !usedRuns.has(r.run))
		.map((r) => r.option)
		.filter((o) => {
			const day = Math.floor(o.start / 1440);
			if (taken.some((t) => overlaps(t, { start: o.start, minutes })) || (perDay.get(day) ?? 0) >= 2) return false;
			perDay.set(day, (perDay.get(day) ?? 0) + 1);
			return true;
		})
		.slice(0, 8);

	let nearMisses: NearMiss[] = [];
	if (!ranked.length) {
		const missing = new Map<number, string[]>();
		for (const { mask } of runs) {
			if (!missing.has(mask)) missing.set(mask, missingRoles(present(mask), size));
		}
		const days = new Set<number>();
		nearMisses = runs
			.map((run) => ({ run, missing: missing.get(run.mask)! }))
			.sort((a, b) => a.missing.length - b.missing.length || startOf(a.run) - startOf(b.run))
			.filter(({ run }) => {
				const day = Math.floor(run.earliest / 1440);
				return !days.has(day) && days.add(day);
			})
			.slice(0, 3)
			.map(({ run, missing }) => ({
				start: startOf(run),
				instant: occurrence(monday, startOf(run), timezone),
				missing,
				away: absent(run.mask)
			}));
	}
	return { suggested, others, nearMisses };
}

/** Checks a lineup sent by the browser. Returns what is wrong, or null. */
export function lineupProblem(
	raid: { start: number; minutes: number; picks: Pick[] },
	size: GroupSize,
	timezone: string,
	players: Player[],
	now: number
): string | null {
	const { start, minutes, picks } = raid;
	if (!Number.isInteger(start) || start < 0 || start >= WEEK_MINUTES || start % STEP) return 'That start time is not valid.';
	if (picks.length !== size || new Set(picks.map((p) => p.playerId)).size !== size) return 'The party is not complete.';
	const roles = { tank: 0, healer: 0, melee: 0, ranged: 0, caster: 0 };
	const instant = occurrence(nextMonday(now, timezone), start, timezone);
	for (const pick of picks) {
		const player = players.find((p) => p.id === pick.playerId);
		if (!player) return 'A player in this lineup has left the group.';
		if (player.lockedJob ? player.lockedJob !== pick.job : !player.jobs.includes(pick.job)) return `${player.name} no longer offers that job.`;
		if (!isFree(player.free, player.timezone, instant, minutes)) return `${player.name} is no longer free at that time.`;
		roles[jobRole(pick.job)]++;
	}
	const support = size === 8 ? 2 : 1;
	if (roles.tank !== support || roles.healer !== support) return 'The party needs the right number of tanks and healers.';
	return null;
}

export interface RaidHealth {
	/** Players who are not free next week. */
	now: string[];
	/** The first later raid that a clock change makes impossible for someone. */
	later: { instant: number; players: string[] } | null;
	left: number;
}

/** Looks half a year ahead, because clock changes shift players in different zones. */
export function raidHealth(
	raid: { start: number; minutes: number; picks: Pick[] },
	timezone: string,
	players: Player[],
	now: number
): RaidHealth {
	const inParty = raid.picks.flatMap((pick) => players.find((p) => p.id === pick.playerId) ?? []);
	const zones = [...new Set([timezone, ...inParty.map((p) => p.timezone)])];
	const monday = nextMonday(now, timezone);
	const seen = new Set<string>();
	const health: RaidHealth = { now: [], later: null, left: raid.picks.length - inParty.length };
	for (let week = 0; week < 27; week++) {
		const instant = occurrence(monday, raid.start, timezone, week);
		const offsets = zones.map((z) => offsetAt(instant, z)).join();
		if (seen.has(offsets)) continue;
		seen.add(offsets);
		const busy = inParty.filter((p) => !isFree(p.free, p.timezone, instant, raid.minutes)).map((p) => p.id);
		if (week === 0) health.now = busy;
		else if (busy.some((id) => !health.now.includes(id))) {
			health.later = { instant, players: busy.filter((id) => !health.now.includes(id)) };
			break;
		}
	}
	return health;
}

/** Pairs of raids from different groups that happen at the same time in the next weeks. */
export function findConflicts<T extends { group: string; timezone: string; start: number; minutes: number }>(
	raids: T[],
	now: number
): { a: T; b: T; instant: number }[] {
	const conflicts: { a: T; b: T; instant: number }[] = [];
	const instants = raids.map((r) => {
		const monday = nextMonday(now, r.timezone);
		return Array.from({ length: 28 }, (_, week) => occurrence(monday, r.start, r.timezone, week - 1));
	});
	for (let i = 0; i < raids.length; i++) {
		for (let j = i + 1; j < raids.length; j++) {
			if (raids[i].group === raids[j].group) continue;
			const clash = instants[i].find(
				(a) =>
					a + raids[i].minutes * 60_000 > now &&
					instants[j].some((b) => a < b + raids[j].minutes * 60_000 && b < a + raids[i].minutes * 60_000)
			);
			if (clash) conflicts.push({ a: raids[i], b: raids[j], instant: clash });
		}
	}
	return conflicts;
}
