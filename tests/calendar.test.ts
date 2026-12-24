import { describe, expect, it } from 'vitest';
import { raidDates } from '../src/lib/calendar.ts';
import { findConflicts } from '../src/lib/planner.ts';
import { calendarFile } from '../src/lib/server/ics.ts';
import { Form } from '../src/lib/server/validate.ts';
import { fromLocalInput, localInput } from '../src/lib/time.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2027, 0, 13, 12); // a Wednesday
const tuesday = { start: (24 + 20) * 60, minutes: 180, timezone: 'Europe/Rome' };

describe('dates of a weekly raid', () => {
	it('starts with the next one and keeps the clock time when clocks change', () => {
		const dates = raidDates(tuesday, NOW, 12);
		expect(dates[0]).toEqual({ week: '2027-01-18', instant: Date.UTC(2027, 0, 19, 19), planned: Date.UTC(2027, 0, 19, 19), state: 'planned' });
		expect(dates).toHaveLength(12);
		expect(dates.at(-1)!.instant).toBe(Date.UTC(2027, 3, 6, 18)); // summer time
	});
	it('keeps a raid that is still going on, and leaves out dates from before it was confirmed', () => {
		const during = Date.UTC(2027, 0, 12, 21);
		expect(raidDates(tuesday, during, 1)[0].week).toBe('2027-01-11');
		expect(raidDates({ ...tuesday, since: during }, during, 1)[0].week).toBe('2027-01-18');
	});
	it('applies cancelled and moved dates, also from a week that is over', () => {
		const moved = Date.UTC(2027, 0, 14, 19);
		const dates = raidDates({ ...tuesday, changes: [{ week: '2027-01-11', movedTo: moved }, { week: '2027-01-18', movedTo: null }] }, NOW, 2);
		expect(dates.map((d) => [d.week, d.state])).toEqual([['2027-01-11', 'moved'], ['2027-01-18', 'cancelled'], ['2027-01-25', 'planned']]);
		expect(dates[0]).toMatchObject({ instant: moved, planned: Date.UTC(2027, 0, 12, 19) });
	});
	it('only sees a conflict when both raids really happen', () => {
		const a = { ...tuesday, group: 'a' };
		const b = { ...tuesday, group: 'b' };
		const next = Date.UTC(2027, 0, 19, 19);
		expect(findConflicts([a, b], NOW)[0].instant).toBe(next);
		expect(findConflicts([a, { ...b, changes: [{ week: '2027-01-18', movedTo: null }] }], NOW)[0].instant).toBe(next + 7 * DAY);
		const thursday = { ...b, start: b.start + 2 * 1440 };
		expect(findConflicts([a, thursday], NOW)).toEqual([]);
		expect(findConflicts([a, { ...thursday, changes: [{ week: '2027-01-18', movedTo: next + HOUR }] }], NOW)).toHaveLength(1);
	});
	it('reads what the date field sends in the zone it was shown in', () => {
		const instant = Date.UTC(2027, 6, 1, 18, 30);
		expect(localInput(instant, 'Europe/Rome')).toBe('2027-07-01T20:30');
		expect(fromLocalInput('2027-07-01T20:30', 'Europe/Rome')).toBe(instant);
		for (const bad of ['', '2027-07-01', '2027-99-01T20:30', 'x']) expect(fromLocalInput(bad, 'Europe/Rome')).toBeNull();
	});
});

describe('calendar file', () => {
	it('is written the way calendar apps expect', () => {
		const file = calendarFile([{ id: 'r-2027-01-18', title: 'Raid: Wipe; again, ünd again '.padEnd(120, 'é'), description: 'a\nb', start: Date.UTC(2027, 0, 19, 19), minutes: 180 }], NOW);
		expect(file).toContain('\r\nDTSTART:20270119T190000Z\r\nDTEND:20270119T220000Z\r\n');
		expect(file).toContain('DESCRIPTION:a\\nb');
		expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
		const lines = file.split('\r\n');
		for (const line of lines) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
		expect(file.replaceAll('\r\n ', '')).toContain('SUMMARY:Raid: Wipe\\; again\\, ünd again');
		expect(file.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
	});
});

describe('strat links', () => {
	const read = (url: string) => {
		const data = new FormData();
		data.set('url', url);
		const form = new Form(data);
		return [form.link('url'), form.problem];
	};
	it('only accepts complete https addresses', () => {
		expect(read(' https://raidplan.io/plan/x ')).toEqual(['https://raidplan.io/plan/x', null]);
		for (const url of ['', 'raidplan.io', 'javascript:alert(1)', 'http://x.example', 'https://a:b@x.example', `https://x.example/${'a'.repeat(500)}`]) expect(read(url)[1], url).toMatch(/https/);
	});
});
