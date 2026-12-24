import { describe, expect, it } from 'vitest';
import { inLootOrder, whoGets, type LootPlayer } from '../src/lib/loot.ts';
import { FIGHTS, isSheet, readGear } from '../src/lib/server/gear.ts';
import { safeReturn } from '../src/lib/server/login.ts';

const sheet = (gear: Record<string, string>, have: Record<string, number> = {}) => ({
	format: 'greed-sheet', version: 2, tier: '7.4', latest: '7.4', jobs: [{ id: 'WAR', on: true }, { id: 'PLD', on: true }],
	tiers: { '7.4': { jobs: [{ id: 'WAR', on: true, weapon: 'raid', gear }], have } }
});

describe('gear from Greed Sheet', () => {
	it('knows what every fight drops', () => {
		expect(FIGHTS.map((f) => f.name)).toEqual(['M9S', 'M10S', 'M11S', 'M12S']);
		expect(FIGHTS.flatMap((f) => f.drops)).toHaveLength(12);
	});
	it('lists what one job still needs', () => {
		const gear = readGear(sheet({ Body: 'raid', Head: 'tome', Legs: 'tome', Ears: 'raid', Neck: 'other' }, { 'Fending/Ears/raid': 1, 'Fending/Head/tome': 1 }), 'WAR')!;
		expect(gear).toEqual({ done: 1, total: 5, got: 1, needs: { Weapon: { count: 1, now: true }, Body: { count: 1, now: true }, twine: { count: 2, now: true } } });
		expect(readGear(sheet({ Head: 'tome' }), 'WAR')!.needs.twine).toEqual({ count: 1, now: false });
	});
	it('has nothing to say about jobs without a set, or broken saves', () => {
		expect(readGear(sheet({ Body: 'raid' }), 'PLD')).toBeNull();
		for (const bad of [undefined, null, {}, [], 'x', { format: 'greed-sheet' }]) {
			expect(readGear(bad, 'WAR')).toBeNull();
			expect(isSheet(bad)).toBe(false);
		}
	});
});

describe('loot', () => {
	const player = (id: string, got: number, now = true): LootPlayer => ({ id, name: id, job: 'WAR', gear: { done: 0, total: 9, got, needs: { twine: { count: 1, now } } } });
	const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
	it('goes to whoever has the least, or follows the order', () => {
		const players = [player('a', 3), player('b', 1), player('c', 0, false), { ...player('d', 0), gear: null }];
		expect(ids(whoGets('twine', players, 'even'))).toEqual(['b', 'a', 'c']);
		expect(ids(whoGets('twine', players, 'order'))).toEqual(['a', 'b', 'c']);
		expect(whoGets('Body', players, 'even')).toEqual([]);
	});
	it('starts with damage dealers, after those the leader placed', () => {
		const p = (id: string, job: string, position: number | null = null) => ({ id, job, position });
		expect(ids(inLootOrder([p('h', 'WHM'), p('t', 'WAR'), p('m', 'SAM'), p('x', 'SGE', 1)]))).toEqual(['x', 'm', 't', 'h']);
	});
});

it('only returns to our own tools after logging in', () => {
	const ok = (to: string) => safeReturn(to, 'https://junegob.eu');
	expect(ok('/raid-tools/greed-sheet/#gear')).toBe('/raid-tools/greed-sheet/#gear');
	for (const bad of ['', '/', '//evil.example/raid-tools/', '/\\evil.example/raid-tools/', 'https://evil.example/raid-tools/', '/raid-tools/../submarines', 'raid-tools/']) expect(ok(bad)).toBeNull();
});
