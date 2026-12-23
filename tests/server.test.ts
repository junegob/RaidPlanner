import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearAttempts, countAttempt, isBlocked } from '../src/lib/server/limits.ts';
import { hashPassword, randomText, verifyPassword } from '../src/lib/server/passwords.ts';
import { Form } from '../src/lib/server/validate.ts';

const form = (values: Record<string, string>) => {
	const data = new FormData();
	for (const [k, v] of Object.entries(values)) data.set(k, v);
	return new Form(data);
};

describe('passwords', () => {
	it('accepts the right one only, and never stores it', async () => {
		const stored = await hashPassword('hunter22');
		expect(stored).toMatch(/^scrypt\$32768\$8\$3\$/);
		expect(stored).not.toContain('hunter22');
		expect(await verifyPassword('hunter22', stored)).toBe(true);
		expect(await verifyPassword('hunter23', stored)).toBe(false);
	}, 20_000);
	it('makes random text of the right length', () => {
		expect(randomText(10)).toMatch(/^[a-z2-9]{10}$/);
		expect(randomText(10)).not.toBe(randomText(10));
	});
});

describe('limits', () => {
	it('blocks after the limit and forgets after the time is up', () => {
		for (let i = 0; i < 3; i++) countAttempt('a', 1000, 0);
		expect(isBlocked('a', 3, 500)).toBe(true);
		expect(isBlocked('a', 4, 500)).toBe(false);
		expect(isBlocked('a', 3, 1000)).toBe(false);
		countAttempt('b', 1000, 0);
		clearAttempts('b');
		expect(isBlocked('b', 1, 0)).toBe(false);
	});
});

describe('form values', () => {
	afterEach(() => vi.restoreAllMocks());
	it('only accepts real FFLogs addresses', () => {
		for (const url of ['http://www.fflogs.com/x', 'https://fflogs.com.evil.example/', 'https://evil.example/?fflogs.com', 'javascript:alert(1)', 'https://a@www.fflogs.com/']) {
			const f = form({ fflogs: url });
			expect(f.fflogs(), url).toBeNull();
			expect(f.problem, url).toMatch(/FFLogs/);
		}
		const ok = form({ fflogs: 'https://www.fflogs.com/guild/id/12' });
		expect(ok.fflogs()).toBe('https://www.fflogs.com/guild/id/12');
		expect(ok.problem).toBeNull();
	});
	it('needs the minimum raids per week to fit under the maximum', () => {
		const good = form({ perWeekMin: '1', perWeekMax: '3' });
		expect(good.perWeek()).toEqual({ min: 1, max: 3 });
		expect(good.problem).toBeNull();
		for (const [perWeekMin, perWeekMax] of [['3', '2'], ['0', '2'], ['1', '8']]) {
			const f = form({ perWeekMin, perWeekMax });
			f.perWeek();
			expect(f.problem).toMatch(/raids per week/);
		}
	});
	it('lets the join password be empty, but not short', () => {
		const empty = form({ join: '' });
		expect(empty.password('join', 'join password', 6, false)).toBe('');
		expect(empty.problem).toBeNull();
		const short = form({ join: 'abc' });
		short.password('join', 'join password', 6, false);
		expect(short.problem).toMatch(/at least 6/);
	});
	it('rejects made-up jobs, repeats and hidden characters', () => {
		for (const jobs of ['', 'PLD,PLD', 'PLD,XXX']) {
			const f = form({ jobs });
			f.jobs();
			expect(f.problem, jobs).not.toBeNull();
		}
		const f = form({ name: 'Nice\u202eeman' });
		f.text('name', 'name', 40);
		expect(f.problem).toMatch(/characters/);
	});
});
