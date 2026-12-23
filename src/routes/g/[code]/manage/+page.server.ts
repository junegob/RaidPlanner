import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { query, transaction } from '#lib/server/db.ts';
import { TOO_MANY, findGroup, getPlayers, remember, requireAccess, requireLeader, tryPassword } from '#lib/server/groups.ts';
import { ImageError, prepareImage, saveImage } from '#lib/server/images.ts';
import { INVITE_DAYS, createInvites } from '#lib/server/invites.ts';
import { hashPassword, randomText } from '#lib/server/passwords.ts';
import { Form, RAID_MINUTES } from '#lib/server/validate.ts';
import { ZONES } from '#lib/server/zones.ts';
import { isJob } from '#lib/jobs.ts';
import { maxPlayers } from '#lib/planner.ts';
import type { Actions, PageServerLoad } from './$types';

export const load = (async (event) => {
	const { group, isLeader } = await requireAccess(event);
	if (!isLeader) return { leader: null, name: group.name, code: group.code };
	const [players, images, [{ open }]] = await Promise.all([
		getPlayers(group.id),
		query<{ kind: string }>('SELECT kind FROM images WHERE group_id = $1', [group.id]),
		query<{ open: number }>('SELECT count(*)::int AS open FROM invites WHERE group_id = $1 AND expires_at > now()', [group.id])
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
			raidMinutes: RAID_MINUTES,
			openInvites: open,
			inviteDays: INVITE_DAYS
		}
	};
}) satisfies PageServerLoad;

export const actions = {
	login: async (event) => {
		await requireAccess(event);
		const group = await findGroup(event.params.code);
		const password = String((await event.request.formData()).get('password') ?? '');
		const { blocked, match } = await tryPassword(event, `leader:${group.id}`, password, [group.leader_hash]);
		if (blocked) return fail(429, { at: 'login', problem: TOO_MANY });
		if (match < 0) return fail(400, { at: 'login', problem: 'That password is not right.' });
		await remember(event, group.id, { leader: true });
		return { at: 'login', done: 'You are logged in as leader.' };
	},
	page: async (event) => {
		const { group } = await requireLeader(event);
		const data = await event.request.formData();
		const form = new Form(data);
		const name = form.text('name', 'group name', 60);
		const description = form.text('description', 'description', 500, false);
		const fflogs = form.fflogs();
		if (form.problem) return fail(400, { at: 'page', problem: form.problem });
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
			if (e instanceof ImageError) return fail(400, { at: 'page', problem: e.message });
			throw e;
		}
		await query('UPDATE groups SET name = $1, description = $2, fflogs_url = $3 WHERE id = $4', [name, description, fflogs, group.id]);
		return { at: 'page', done: 'Group page saved.' };
	},
	settings: async (event) => {
		const { group } = await requireLeader(event);
		const form = new Form(await event.request.formData());
		const size = form.oneOf('size', 'number of players', [4, 8]) as 4 | 8;
		const minutes = form.oneOf('minutes', 'raid length', RAID_MINUTES);
		const perWeek = form.perWeek();
		const timezone = form.timezone();
		if (form.problem) return fail(400, { at: 'settings', problem: form.problem });
		const problem = await transaction(async (query) => {
			await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [group.id]);
			const [{ count }] = await query<{ count: number }>('SELECT count(*)::int AS count FROM players WHERE group_id = $1', [group.id]);
			if (count > maxPlayers(size)) return `A group of ${size} can have up to ${maxPlayers(size)} players. Remove some first.`;
			await query('UPDATE groups SET size = $1, raid_minutes = $2, raids_per_week_min = $3, raids_per_week = $4, timezone = $5 WHERE id = $6', [size, minutes, perWeek.min, perWeek.max, timezone, group.id]);
			// Confirmed lineups only make sense for the party size and zone they were made for.
			if (size !== group.size || timezone !== group.timezone) await query('DELETE FROM raids WHERE group_id = $1', [group.id]);
			return null;
		});
		return problem ? fail(409, { at: 'settings', problem }) : { at: 'settings', done: 'Raid settings saved.' };
	},
	player: async (event) => {
		const { group } = await requireLeader(event);
		const data = await event.request.formData();
		const locked = String(data.get('locked') ?? '');
		if (locked && !isJob(locked)) return fail(400, { at: String(data.get('id')), problem: 'Choose a job from the list.' });
		await query(
			`UPDATE players SET locked_job = CASE WHEN $1 = '' OR $1 = ANY(jobs) OR $1 = locked_job THEN nullif($1, '') ELSE locked_job END, always_in = $2
			 WHERE id::text = $3 AND group_id = $4`,
			[locked, data.get('always') === 'on', String(data.get('id')), group.id]
		);
		return { at: String(data.get('id')), done: 'Player saved. Raids you already confirmed do not change.' };
	},
	reset: async (event) => {
		const { group } = await requireLeader(event);
		const id = String((await event.request.formData()).get('id'));
		const password = randomText(12);
		const [player] = await query<{ id: string; name: string }>(
			'UPDATE players SET password_hash = $1 WHERE id::text = $2 AND group_id = $3 RETURNING id, name',
			[await hashPassword(password), id, group.id]
		);
		if (!player) return fail(404, { at: id, problem: 'This player has left the group.' });
		await query('UPDATE memberships SET player_id = NULL WHERE player_id = $1', [player.id]);
		return { at: id, reset: { name: player.name, password } };
	},
	removePlayer: async (event) => {
		const { group } = await requireLeader(event);
		const id = String((await event.request.formData()).get('id'));
		await transaction(async (query) => {
			// They also lose access to the group, unless they are a leader too.
			await query('DELETE FROM memberships WHERE player_id::text = $1 AND group_id = $2 AND NOT is_leader', [id, group.id]);
			await query('DELETE FROM players WHERE id::text = $1 AND group_id = $2', [id, group.id]);
		});
		return { at: 'players', done: `Player removed. ${group.has_password ? 'Change the join password if they should not come back.' : 'They need a new invite link to come back.'}` };
	},
	active: async (event) => {
		const { group } = await requireLeader(event);
		const active = (await event.request.formData()).get('active') === 'true';
		await query('UPDATE groups SET active = $1 WHERE id = $2', [active, group.id]);
		return { at: 'active', done: active ? 'The group is active again.' : 'The group is now inactive.' };
	},
	invites: async (event) => {
		const { group } = await requireLeader(event);
		const form = new Form(await event.request.formData());
		const count = form.oneOf('count', 'number of links', Array.from({ length: maxPlayers(group.size) }, (_, i) => i + 1));
		if (form.problem) return fail(400, { at: 'invites', problem: form.problem });
		const invites = await createInvites(group.id, count);
		if (!invites) return fail(409, { at: 'invites', problem: 'There are too many unused links. Cancel them first.' });
		return { at: 'invites', invites };
	},
	cancelInvites: async (event) => {
		const { group } = await requireLeader(event);
		await query('DELETE FROM invites WHERE group_id = $1', [group.id]);
		return { at: 'invites', done: 'All unused invite links are cancelled.' };
	},
	removeJoinPassword: async (event) => {
		const { group } = await requireLeader(event);
		await query('UPDATE groups SET join_hash = NULL WHERE id = $1', [group.id]);
		await query('DELETE FROM memberships WHERE group_id = $1 AND NOT is_leader', [group.id]);
		return { at: 'joinPassword', done: 'Join password removed. New people need an invite link. Everyone except leaders is logged out; players can come back with their name and own password.' };
	},
	joinPassword: async (event) => {
		const { group } = await requireLeader(event);
		const form = new Form(await event.request.formData());
		const password = form.password('password', 'join password', 6);
		if (form.problem) return fail(400, { at: 'joinPassword', problem: form.problem });
		await query('UPDATE groups SET join_hash = $1 WHERE id = $2', [await hashPassword(password), group.id]);
		if (!group.has_password) return { at: 'joinPassword', done: 'Join password set. Share it together with the group link.' };
		await query('DELETE FROM memberships WHERE group_id = $1 AND NOT is_leader', [group.id]);
		return { at: 'joinPassword', done: 'Join password changed. Everyone except leaders is logged out; players can come back with their name and own password.' };
	},
	leaderPassword: async (event) => {
		const { group, session } = await requireLeader(event);
		const form = new Form(await event.request.formData());
		const password = form.password('password', 'leader password', 8);
		if (form.problem) return fail(400, { at: 'leaderPassword', problem: form.problem });
		await query('UPDATE groups SET leader_hash = $1 WHERE id = $2', [await hashPassword(password), group.id]);
		await query('UPDATE memberships SET is_leader = false WHERE group_id = $1 AND session_hash <> $2', [group.id, session]);
		return { at: 'leaderPassword', done: 'Leader password changed. Other leaders have to log in again.' };
	},
	delete: async (event) => {
		const { group } = await requireLeader(event);
		// Capitals and extra spaces do not matter; the browser does not even show double spaces.
		const plain = (text: string) => text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
		const typed = String((await event.request.formData()).get('confirm') ?? '');
		if (plain(typed) !== plain(group.name)) return fail(400, { at: 'delete', problem: 'That is not the name of this group. Nothing was deleted.' });
		await query('DELETE FROM groups WHERE id = $1', [group.id]);
		redirect(303, resolve('/'));
	}
} satisfies Actions;
