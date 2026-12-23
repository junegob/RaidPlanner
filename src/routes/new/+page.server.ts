import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { query } from '#lib/server/db.ts';
import { clientAddress, remember } from '#lib/server/groups.ts';
import { countAttempt, isBlocked } from '#lib/server/limits.ts';
import { hashPassword, randomText } from '#lib/server/passwords.ts';
import { Form, RAID_MINUTES } from '#lib/server/validate.ts';
import { ZONES } from '#lib/server/zones.ts';
import type { Actions } from './$types';

export const load = () => ({ zones: ZONES, raidMinutes: RAID_MINUTES });

export const actions = {
	default: async (event) => {
		const form = new Form(await event.request.formData());
		const name = form.text('name', 'group name', 60);
		const size = form.oneOf('size', 'number of players', [4, 8]);
		const minutes = form.oneOf('minutes', 'raid length', RAID_MINUTES);
		const perWeek = form.perWeek();
		const timezone = form.timezone();
		const join = form.password('join', 'join password', 6, false);
		const leader = form.password('leader', 'leader password', 8);
		if (!form.problem && join === leader) form.problem = 'Use two different passwords.';
		if (form.problem) return fail(400, { problem: form.problem });

		const own = `create:${clientAddress(event)}`;
		if (isBlocked(own, 10) || isBlocked('create', 200)) return fail(429, { problem: 'Too many new groups. Try again in an hour.' });
		countAttempt(own, 3_600_000);
		countAttempt('create', 3_600_000);

		const code = randomText(10);
		const [joinHash, leaderHash] = await Promise.all([join ? hashPassword(join) : null, hashPassword(leader)]);
		const [{ id }] = await query<{ id: string }>(
			`INSERT INTO groups (code, name, size, raid_minutes, raids_per_week_min, raids_per_week, timezone, join_hash, leader_hash)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
			[code, name, size, minutes, perWeek.min, perWeek.max, timezone, joinHash, leaderHash]
		);
		await remember(event, id, { leader: true });
		redirect(303, resolve('/g/[code]', { code }));
	}
} satisfies Actions;
