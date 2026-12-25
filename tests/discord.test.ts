import { describe, expect, it, vi } from 'vitest';
import { COMMANDS } from '../src/lib/server/discord/commands.ts';
import { dueDates, message, plain } from '../src/lib/server/discord/posts.ts';
import { SLOTS, describeFree, markFree } from '../src/lib/time.ts';

vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));

const never = '0'.repeat(SLOTS);
const HOUR = 3_600_000;

describe('free times in commands', () => {
	it('marks and describes them, also over midnight and over the end of the week', () => {
		const free = markFree(never, [1, 6], 20 * 60, 60, true);
		expect(describeFree(free)).toBe('Tuesday 20:00–01:00\nSunday 20:00–01:00');
		expect(describeFree(markFree(free, [1], 20 * 60, 0, false))).toBe('Wednesday 00:00–01:00\nSunday 20:00–01:00');
		expect(describeFree(markFree(never, [0, 1], 0, 0, true))).toBe('Monday 00:00–Wednesday 00:00');
		expect(describeFree(markFree(never, [0, 1, 2, 3, 4, 5, 6], 0, 0, true))).toBe('Always');
		expect(describeFree(never)).toBe('');
	});
});

describe('posts', () => {
	it('shows text as it was written, and pings nobody by accident', () => {
		expect(plain('<@1> # hi_there https://a.example/x_y')).toBe('\\<\\@1\\> \\# hi\\_there <https://a.example/x_y>');
		expect(message('x'.repeat(5000), 'abc').content.length).toBeLessThan(2000);
		expect(message('@everyone', 'abc').allowed_mentions).toEqual({ parse: [], users: [] });
	});
	it('reminds between the chosen time and the start, but not about cancelled dates', () => {
		const start = Date.UTC(2027, 0, 19, 19);
		const raid = { id: 'r', start: (24 + 20) * 60, minutes: 180, timezone: 'Europe/Rome', since: start - 30 * 24 * HOUR, changes: [] };
		expect(dueDates(raid, 60, start - HOUR - 1)).toEqual([]);
		expect(dueDates(raid, 60, start - HOUR).map((d) => d.instant)).toEqual([start]);
		expect(dueDates(raid, 60, start)).toEqual([]);
		expect(dueDates({ ...raid, changes: [{ week: '2027-01-18', movedTo: null }] }, 60, start - HOUR)).toEqual([]);
	});
});

it('keeps to the limits Discord has for commands', () => {
	const walk = (o: { name: string; description: string; options?: object[]; choices?: { name: string }[] }) => {
		expect(o.name).toMatch(/^[-_a-z0-9]{1,32}$/);
		expect(o.description.length).toBeLessThanOrEqual(100);
		expect(o.choices?.length ?? 0).toBeLessThanOrEqual(25);
		const options = (o.options ?? []) as (typeof o & { required?: boolean })[];
		expect(options.length).toBeLessThanOrEqual(25);
		const required = options.map((x) => !!x.required);
		expect(required).toEqual([...required].sort((a, b) => Number(b) - Number(a))); // required ones first
		options.forEach(walk);
	};
	COMMANDS.forEach(walk);
});
