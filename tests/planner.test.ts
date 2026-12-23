import { describe, expect, it } from 'vitest';
import { findConflicts, lineupProblem, missingRoles, overlaps, planWeek, raidHealth, solve, type GroupSize, type Player } from '../src/lib/planner.ts';
import { jobRole } from '../src/lib/jobs.ts';
import { describeInstant, isFree, nextMonday, occurrence, weekMinute } from '../src/lib/time.ts';

const at = (day: number, hour: number) => (day * 24 + hour) * 60;
/** free('1 19-23', …): day 0 is Monday; the end may pass midnight. */
function free(...ranges: string[]) {
	const slots = Array(336).fill('0');
	for (const range of ranges) {
		const [day, from, to] = range.split(/[ -]/).map(Number);
		for (let s = (day * 24 + from) * 2; s < (day * 24 + to) * 2; s++) slots[s % 336] = '1';
	}
	return slots.join('');
}
let id = 0;
const player = (jobs: string, over: Partial<Player> = {}): Player => ({
	id: `p${++id}`, name: `Player ${id}`, timezone: 'Europe/Rome', jobs: jobs.split(' '),
	free: free('1 19-23'), lockedJob: null, alwaysIn: false, ...over
});
const party = (over: Partial<Player> = {}) =>
	['PLD', 'WAR', 'WHM', 'SGE', 'MNK', 'DRG', 'BRD', 'BLM'].map((j) => player(j, over));
const WINTER = Date.UTC(2027, 0, 13, 12);
const plan = (players: Player[], over = {}) =>
	planWeek({ size: 8, minutes: 180, perWeekMin: 1, perWeekMax: 1, timezone: 'Europe/Rome', players, confirmed: [], now: WINTER, ...over });
const jobOf = (l: { picks: { playerId: string; job: string }[] } | null, p: Player) => l?.picks.find((x) => x.playerId === p.id)?.job;

describe('lineups', () => {
	it('fills a standard party of 8', () => {
		const l = solve(party(), 8)!;
		expect(l.picks.map((p) => jobRole(p.job))).toEqual(['tank', 'tank', 'healer', 'healer', 'melee', 'melee', 'ranged', 'caster']);
		expect(l).toMatchObject({ broken: 0, duplicates: [], cost: 0 });
	});
	it('fills a light party of 4 and prefers different kinds of DPS', () => {
		const a = player('MNK'), b = player('SAM BRD');
		const l = solve([player('PLD'), player('WHM'), a, b], 4)!;
		expect(l.broken).toBe(0);
		expect(jobOf(l, b)).toBe('BRD');
	});
	it('allows two of a kind in a light party when there is no other way', () => {
		expect(solve([player('PLD'), player('WHM'), player('MNK'), player('SAM')], 4)!.broken).toBe(1);
	});
	it('puts the DPS split above job preference', () => {
		const flex = player('SAM RPR VPR NIN BLM');
		const l = solve([...party().slice(0, 7), flex], 8)!;
		expect(l.broken).toBe(0);
		expect(jobOf(l, flex)).toBe('BLM');
	});
	it('breaks the split only when it must, as little as possible', () => {
		expect(solve([...party().slice(0, 7), player('SAM')], 8)!.broken).toBe(1);
		expect(solve([...party().slice(0, 6), player('SAM'), player('NIN')], 8)!.broken).toBe(2);
	});
	it('never changes the number of tanks and healers', () => {
		expect(solve([...party().slice(1), player('SAM')], 8)).toBeNull();
	});
	it('avoids duplicate jobs, even at the cost of a preference', () => {
		const a = player('PLD'), b = player('PLD GNB');
		expect(jobOf(solve([a, b, ...party().slice(2)], 8), b)).toBe('GNB');
		expect(solve([a, player('PLD'), ...party().slice(2)], 8)!.duplicates).toEqual(['PLD']);
	});
	it('gives people the jobs they like most', () => {
		const a = player('WHM PLD'), b = player('PLD WHM');
		const l = solve([a, b, player('SGE'), player('WAR'), ...party().slice(4)], 8)!;
		expect([jobOf(l, a), jobOf(l, b)]).toEqual(['WHM', 'PLD']);
	});
	it('respects a locked job and an always-in player', () => {
		const locked = player('MNK PLD', { lockedJob: 'PLD' });
		expect(jobOf(solve([locked, player('WAR'), ...party().slice(2)], 8), locked)).toBe('PLD');
		const sub = player('SCH AST GNB', { alwaysIn: true });
		expect(jobOf(solve([...party(), sub], 8), sub)).toBeDefined();
	});
	it('matches brute force on small random groups', () => {
		const pool = ['PLD', 'WAR', 'WHM', 'SGE', 'MNK', 'SAM', 'BRD', 'DNC', 'BLM', 'RDM'];
		let seed = 7;
		const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
		let solvable = 0;
		for (let round = 0; round < 300; round++) {
			const ps = Array.from({ length: 4 + rnd(3) }, () =>
				player([...new Set(Array.from({ length: 1 + rnd(4) }, () => pool[rnd(pool.length)]))].join(' '))
			);
			let best: [number, number] | null = null;
			const go = (i: number, jobs: [string, number][]) => {
				if (jobs.length === 4) {
					const roles = jobs.map(([j]) => jobRole(j));
					const dps = roles.filter((r) => r !== 'tank' && r !== 'healer');
					if (roles.filter((r) => r === 'tank').length !== 1 || roles.filter((r) => r === 'healer').length !== 1) return;
					const broken = dps[0] === dps[1] ? 1 : 0;
					const cost = jobs.reduce((s, [, r]) => s + 10 * r * r, 0) + (new Set(jobs.map(([j]) => j)).size < 4 ? 1e5 : 0);
					if (!best || broken < best[0] || (broken === best[0] && cost < best[1])) best = [broken, cost];
					return;
				}
				if (i === ps.length) return;
				go(i + 1, jobs);
				ps[i].jobs.forEach((j, r) => go(i + 1, [...jobs, [j, r]]));
			};
			go(0, []);
			const l = solve(ps, 4);
			expect(l && [l.broken, l.cost]).toEqual(best);
			if (l) solvable++;
		}
		expect(solvable).toBeGreaterThan(50);
	});
});

describe('weekly plan', () => {
	it('finds the shared evening and the range of possible starts', async () => {
		const { suggested } = await plan(party());
		expect(suggested).toHaveLength(1);
		expect(suggested[0]).toMatchObject({ start: at(1, 19), earliest: at(1, 19), latest: at(1, 20), away: [], subs: [] });
	});
	it('spreads raids over different days', async () => {
		const { suggested } = await plan(party({ free: free('1 19-23', '3 19-23', '5 10-23') }), { perWeekMin: 3, perWeekMax: 3 });
		expect(suggested.map((s) => Math.floor(s.start / 1440))).toEqual([1, 3, 5]);
	});
	it('uses one day twice only when there is no other day', async () => {
		const { suggested } = await plan(party({ free: free('5 10-23') }), { perWeekMin: 2, perWeekMax: 2 });
		expect(suggested.map((s) => s.start)).toEqual([at(5, 15), at(5, 18)]);
		expect(suggested[0]).toMatchObject({ earliest: at(5, 10), latest: at(5, 15) });
	});
	it('prefers a time with a standard party over one with a broken split', async () => {
		const both = free('1 19-22', '3 19-22');
		const ps = [...party({ free: both }).slice(0, 7), player('SAM', { free: free('1 19-22') }), player('BLM', { free: free('3 19-22') })];
		const { suggested, others } = await plan(ps);
		expect(suggested[0]).toMatchObject({ start: at(3, 19), broken: 0 });
		expect(others[0]).toMatchObject({ start: at(1, 19), broken: 1 });
	});
	it('shares bench time between equal players', async () => {
		const both = free('1 19-22', '3 19-22');
		const a = player('BLM', { free: both }), b = player('SMN', { free: both });
		const { suggested } = await plan([...party({ free: both }).slice(0, 7), a, b], { perWeekMin: 2, perWeekMax: 2 });
		expect(new Set(suggested.flatMap((s) => s.subs))).toEqual(new Set([a.id, b.id]));
	});
	it('only plans what is still missing next to confirmed raids', async () => {
		const ps = party({ free: free('1 19-23', '3 19-23') });
		const confirmed = [{ start: at(1, 19), minutes: 180, picks: [] }];
		expect((await plan(ps, { perWeekMin: 2, perWeekMax: 2, confirmed })).suggested.map((s) => s.start)).toEqual([at(3, 19)]);
		expect((await plan(ps, { perWeekMin: 1, perWeekMax: 1, confirmed })).suggested).toEqual([]);
	});
	it('adds optional raids up to the maximum, but only with a standard party', async () => {
		const days = free('1 19-22', '3 19-22', '5 19-22');
		const ps = [...party({ free: days }).slice(0, 7), player('SAM', { free: days }), player('BLM', { free: free('1 19-22', '3 19-22') })];
		const range = await plan(ps, { perWeekMin: 1, perWeekMax: 3 });
		expect(range.suggested.map((s) => [Math.floor(s.start / 1440), s.optional])).toEqual([[1, false], [3, true]]);
		expect(range.others.map((s) => [Math.floor(s.start / 1440), s.broken])).toEqual([[5, 1]]);
		const strict = await plan(ps, { perWeekMin: 3, perWeekMax: 3 });
		expect(strict.suggested.map((s) => [s.broken, s.optional])).toEqual([[0, false], [0, false], [1, false]]);
	});
	it('says what is missing when no party is possible', async () => {
		const ps = party();
		ps[2].free = free('4 19-23');
		const { suggested, nearMisses } = await plan(ps);
		expect(suggested).toEqual([]);
		expect(nearMisses[0]).toMatchObject({ start: at(1, 19), missing: ['healer'], away: [ps[2].id] });
	});
	it('counts a flexible player once when naming what is missing', () => {
		expect(missingRoles([player('PLD WHM'), player('MNK'), player('BRD')], 4)).toHaveLength(1);
	});
	it('handles raids that pass midnight on Sunday', async () => {
		const { suggested } = await plan(party({ free: free('6 22-26') }));
		expect(suggested[0].start).toBe(at(6, 22));
	});
	it('stays quick for a full group with every job and different times', async () => {
		const all = 'PLD WAR DRK GNB WHM SCH AST SGE MNK DRG NIN SAM RPR VPR BRD MCH DNC BLM SMN RDM PCT';
		const ps = Array.from({ length: 16 }, (_, i) => player(all, { free: free(...[0, 1, 2, 3, 4, 5, 6].map((d) => `${d} ${8 + (i % 7)}-${16 + ((i * 5) % 8)}`)) }));
		const start = performance.now();
		expect((await plan(ps, { perWeekMin: 3, perWeekMax: 3 })).suggested).toHaveLength(3);
		expect(performance.now() - start).toBeLessThan(4000);
	});
});

describe('time zones and clock changes', () => {
	it('lines up players in different zones', async () => {
		const ps = party();
		ps[7] = player('BLM', { timezone: 'America/New_York', free: free('1 13-17') });
		expect((await plan(ps)).suggested[0].start).toBe(at(1, 19));
	});
	it('uses the real difference in the weeks when only the US has changed its clocks', async () => {
		const ps = party();
		ps[7] = player('BLM', { timezone: 'America/New_York', free: free('1 13-16') });
		// 15–28 March 2027: Rome is 5 hours ahead of New York instead of 6.
		const { suggested, nearMisses } = await plan(ps, { now: Date.UTC(2027, 2, 10, 12) });
		expect(suggested).toEqual([]);
		expect(nearMisses[0].missing).toEqual(['DPS']);
	});
	it('warns about a confirmed raid that a clock change will break', () => {
		const ps = party();
		ps[7] = player('BLM', { timezone: 'America/New_York', free: free('1 13-16') });
		const raid = { start: at(1, 19), minutes: 180, picks: ps.map((p) => ({ playerId: p.id, job: p.jobs[0] })) };
		const health = raidHealth(raid, 'Europe/Rome', ps, WINTER);
		expect(health.now).toEqual([]);
		expect(health.later?.players).toEqual([ps[7].id]);
		expect(new Date(health.later!.instant).toISOString()).toBe('2027-03-16T18:00:00.000Z');
	});
	it('keeps the wall-clock time across a change', () => {
		const monday = nextMonday(Date.UTC(2027, 2, 17), 'Europe/Rome');
		expect(new Date(occurrence(monday, at(1, 20), 'Europe/Rome')).toISOString()).toBe('2027-03-23T19:00:00.000Z');
		expect(new Date(occurrence(monday, at(1, 20), 'Europe/Rome', 1)).toISOString()).toBe('2027-03-30T18:00:00.000Z');
	});
	it('moves a skipped time forward', () => {
		const monday = nextMonday(Date.UTC(2027, 2, 17), 'Europe/Rome');
		expect(describeInstant(occurrence(monday, at(6, 2) + 30, 'Europe/Rome'), 'Europe/Rome')).toBe('Sunday 03:30');
	});
	it('works in zones with a 45-minute offset', () => {
		const instant = Date.UTC(2027, 0, 12, 14, 15); // Tuesday 20:00 in Kathmandu
		expect(weekMinute(instant, 'Asia/Kathmandu')).toBe(at(1, 20));
		expect(isFree(free('1 20-22'), 'Asia/Kathmandu', instant, 120)).toBe(true);
		expect(isFree(free('1 20-22'), 'Asia/Kathmandu', instant - 15 * 60_000, 120)).toBe(false);
	});
});

describe('checks', () => {
	const raidOf = (ps: Player[]) => ({ start: at(1, 19), minutes: 180, picks: ps.map((p) => ({ playerId: p.id, job: p.jobs[0] })) });
	const problem = (raid: ReturnType<typeof raidOf>, ps: Player[], size: GroupSize = 8) => lineupProblem(raid, size, 'Europe/Rome', ps, WINTER);
	it('accepts a good lineup and rejects altered ones', () => {
		const ps = party();
		expect(problem(raidOf(ps), ps)).toBeNull();
		expect(problem({ ...raidOf(ps), start: at(2, 19) }, ps)).toMatch(/no longer free/);
		expect(problem({ ...raidOf(ps), picks: raidOf(ps).picks.slice(1) }, ps)).toMatch(/not complete/);
		expect(problem(raidOf(ps), ps.slice(1))).toMatch(/left the group/);
		const noTank = [player('SAM'), ...ps.slice(1)];
		expect(problem(raidOf(noTank), noTank)).toMatch(/tanks and healers/);
	});
	it('detects overlap across the end of the week', () => {
		expect(overlaps({ start: at(6, 23), minutes: 180 }, { start: at(0, 1), minutes: 60 })).toBe(true);
		expect(overlaps({ start: at(1, 19), minutes: 120 }, { start: at(1, 21), minutes: 60 })).toBe(false);
	});
	it('finds conflicts between groups in different zones, not within one', () => {
		const a = { group: 'a', timezone: 'Europe/Rome', start: at(1, 20), minutes: 120 };
		const b = { group: 'b', timezone: 'America/New_York', start: at(1, 15), minutes: 120 };
		expect(findConflicts([a, b], WINTER)).toHaveLength(1);
		expect(findConflicts([a, { ...a, start: at(1, 21) }], WINTER)).toEqual([]);
		expect(findConflicts([a, { ...b, start: at(1, 18) }], WINTER)).toEqual([]);
	});
});
