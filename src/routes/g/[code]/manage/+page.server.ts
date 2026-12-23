import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { query, transaction } from '#lib/server/db.ts';
import { TOO_MANY, findGroup, getPlayers, remember, requireAccess, requireLeader, tryPassword } from '#lib/server/groups.ts';
import { ImageError, prepareImage, saveImage } from '#lib/server/images.ts';
import { hashPassword, randomText } from '#lib/server/passwords.ts';
import { Form, RAID_MINUTES } from '#lib/server/validate.ts';
import { ZONES } from '#lib/server/zones.ts';
import { isJob } from '#lib/jobs.ts';
import { maxPlayers } from '#lib/planner.ts';
import type { Actions, PageServerLoad } from './$types';

export const load = (async (event) => {
	const { group, isLeader } = await requireAccess(event);
	if (!isLeader) return { leader: null, name: group.name, code: group.code };
	const [players, images] = await Promise.all([
		getPlayers(group.id),
		query<{ kind: string }>('SELECT kind FROM images WHERE group_id = $1', [group.id])
	]);
	const { id: _, ...shown } = group;
	return {
		name: group.name,
		code: group.code,
		leader: {
			group: shown,
			images: images.map((i) => i.kind),
			players: players.map(({ id, name, jobs, lockedJob, alwaysIn }) => ({ id, name, jobs, lockedJob, alwaysIn })),
			zones: ZONES,
			raidMinutes: RAID_MINUTES
		}
	};
}) satisfies PageServerLoad;

export const actions = {
	login: async (event) => {
		await requireAccess(event);
		const group = await findGroup(event.params.code);
		const password = String((await event.request.formData()).get('password') ?? '');
		const { blocked, match } = await tryPassword(event, `leader:${group.id}`, password, [group.leader_hash]);
		if (blocked) return fail(429, { problem: TOO_MANY });
		if (match < 0) return fail(400, { problem: 'That password is not right.' });
		await remember(event, group.id, { leader: true });
		return { done: 'You are logged in as leader.' };
	},
	page: async (event) => {
		const { group } = await requireLeader(event);
		const data = await event.request.formData();
		const form = new Form(data);
		const name = form.text('name', 'group name', 60);
		const description = form.text('description', 'description', 500, false);
		const fflogs = form.fflogs();
		if (form.problem) return fail(400, { problem: form.problem });
		try {
			const prepared: ['logo' | 'picture', Buffer][] = [];
			for (const kind of ['logo', 'picture'] as const) {
				const file = data.get(kind);
				if (file instanceof File && file.size) prepared.push([kind, await prepareImage(file, kind)]);
			}
			for (const kind of ['logo', 'picture']) {
				if (data.get(`remove-${kind}`)) await query('DELETE FROM images WHERE group_id = $1 AND kind = $2', [group.id, kind]);
			}
			for (const [kind, image] of prepared) await saveImage(group.id, kind, image);
		} catch (e) {
			if (e instanceof ImageError) return fail(400, { problem: e.message });
			throw e;
		}
		await query('UPDATE groups SET name = $1, description = $2, fflogs_url = $3 WHERE id = $4', [name, description, fflogs, group.id]);
		return { done: 'Group page saved.' };
	},
	settings: async (event) => {
		const { group } = await requireLeader(event);
		const form = new Form(await event.request.formData());
		const size = form.oneOf('size', 'number of players', [4, 8]) as 4 | 8;
		const minutes = form.oneOf('minutes', 'raid length', RAID_MINUTES);
		const perWeek = form.oneOf('perWeek', 'raids per week', [1, 2, 3, 4, 5, 6, 7]);
		const timezone = form.timezone();
		if (form.problem) return fail(400, { problem: form.problem });
		const problem = await transaction(async (query) => {
			await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [group.id]);
			const [{ count }] = await query<{ count: number }>('SELECT count(*)::int AS count FROM players WHERE group_id = $1', [group.id]);
			if (count > maxPlayers(size)) return `A group of ${size} can have up to ${maxPlayers(size)} players. Remove some first.`;
			await query('UPDATE groups SET size = $1, raid_minutes = $2, raids_per_week = $3, timezone = $4 WHERE id = $5', [size, minutes, perWeek, timezone, group.id]);
			// Confirmed lineups only make sense for the party size and zone they were made for.
			if (size !== group.size || timezone !== group.timezone) await query('DELETE FROM raids WHERE group_id = $1', [group.id]);
			return null;
		});
		return problem ? fail(409, { problem }) : { done: 'Raid settings saved.' };
	},
	player: async (event) => {
		const { group } = await requireLeader(event);
		const data = await event.request.formData();
		const locked = String(data.get('locked') ?? '');
		if (locked && !isJob(locked)) return fail(400, { problem: 'Choose a job from the list.' });
		await query(
			`UPDATE players SET locked_job = CASE WHEN $1 = '' OR $1 = ANY(jobs) OR $1 = locked_job THEN nullif($1, '') ELSE locked_job END, always_in = $2
			 WHERE id::text = $3 AND group_id = $4`,
			[locked, data.get('always') === 'on', String(data.get('id')), group.id]
		);
		return { done: 'Player saved. Raids you already confirmed do not change.' };
	},
	reset: async (event) => {
		const { group } = await requireLeader(event);
		const id = String((await event.request.formData()).get('id'));
		const password = randomText(12);
		const [player] = await query<{ id: string; name: string }>(
			'UPDATE players SET password_hash = $1 WHERE id::text = $2 AND group_id = $3 RETURNING id, name',
			[await hashPassword(password), id, group.id]
		);
		if (!player) return fail(404, { problem: 'This player has left the group.' });
		await query('UPDATE memberships SET player_id = NULL WHERE player_id = $1', [player.id]);
		return { reset: { name: player.name, password } };
	},
	removePlayer: async (event) => {
		const { group } = await requireLeader(event);
		const id = String((await event.request.formData()).get('id'));
		await transaction(async (query) => {
			// They also lose access to the group, unless they are a leader too.
			await query('DELETE FROM memberships WHERE player_id::text = $1 AND group_id = $2 AND NOT is_leader', [id, group.id]);
			await query('DELETE FROM players WHERE id::text = $1 AND group_id = $2', [id, group.id]);
		});
		return { done: 'Player removed. Change the join password if they should not come back.' };
	},
	active: async (event) => {
		const { group } = await requireLeader(event);
		const active = (await event.request.formData()).get('active') === 'true';
		await query('UPDATE groups SET active = $1 WHERE id = $2', [active, group.id]);
		return { done: active ? 'The group is active again.' : 'The group is now inactive.' };
	},
	joinPassword: async (event) => {
		const { group } = await requireLeader(event);
		const form = new Form(await event.request.formData());
		const password = form.password('password', 'join password', 6);
		if (form.problem) return fail(400, { problem: form.problem });
		await query('UPDATE groups SET join_hash = $1 WHERE id = $2', [await hashPassword(password), group.id]);
		await query('DELETE FROM memberships WHERE group_id = $1 AND NOT is_leader', [group.id]);
		return { done: 'Join password changed. Everyone except leaders has to enter it again.' };
	},
	leaderPassword: async (event) => {
		const { group, session } = await requireLeader(event);
		const form = new Form(await event.request.formData());
		const password = form.password('password', 'leader password', 8);
		if (form.problem) return fail(400, { problem: form.problem });
		await query('UPDATE groups SET leader_hash = $1 WHERE id = $2', [await hashPassword(password), group.id]);
		await query('UPDATE memberships SET is_leader = false WHERE group_id = $1 AND session_hash <> $2', [group.id, session]);
		return { done: 'Leader password changed. Other leaders have to log in again.' };
	},
	delete: async (event) => {
		const { group } = await requireLeader(event);
		const typed = String((await event.request.formData()).get('confirm') ?? '').trim();
		if (typed !== group.name) return fail(400, { problem: 'Type the group name exactly to delete it.' });
		await query('DELETE FROM groups WHERE id = $1', [group.id]);
		redirect(303, resolve('/'));
	}
} satisfies Actions;
