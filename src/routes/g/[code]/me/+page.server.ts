import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { query, transaction } from '#lib/server/db.ts';
import { TOO_MANY, getChannel, getPlayers, remember, requireAccess, tryPassword } from '#lib/server/groups.ts';
import { hashPassword } from '#lib/server/passwords.ts';
import { Form } from '#lib/server/validate.ts';
import { ZONES } from '#lib/server/zones.ts';
import { maxPlayers } from '#lib/planner.ts';
import type { Actions, PageServerLoad } from './$types';

export const load = (async (event) => {
	const { group, playerId, session } = await requireAccess(event);
	const players = await getPlayers(group.id);
	const me = players.find((p) => p.id === playerId);
	const elsewhere = await query<{ code: string; name: string; timezone: string; free: string }>(
		`SELECT g.code, g.name, p.timezone, p.free FROM memberships m
		 JOIN players p ON p.id = m.player_id JOIN groups g ON g.id = m.group_id
		 WHERE m.session_hash = $1 AND g.id <> $2 ORDER BY g.last_used_at DESC`,
		[session, group.id]
	);
	const [mine] = playerId ? await query<{ ping: boolean }>('SELECT ping FROM players WHERE id = $1', [playerId]) : [];
	return {
		ping: (await canPing(event.locals.account, group.id)) ? (mine?.ping ?? true) : null,
		channel: await getChannel(group.id),
		group: { code: group.code, name: group.name },
		me: me ? { name: me.name, timezone: me.timezone, jobs: me.jobs, free: me.free, lockedJob: me.lockedJob } : null,
		players: players.map(({ id, name }) => ({ id, name })),
		full: players.length >= maxPlayers(group.size),
		elsewhere,
		zones: ZONES
	};
}) satisfies PageServerLoad;

/** Whether the bot can ping this person here. */
async function canPing(account: string | null, group: string) {
	if (!account) return false;
	return (await query("SELECT 1 FROM discord_channels d JOIN identities i ON i.account_id = $1 AND i.provider = 'discord' WHERE d.group_id = $2", [account, group])).length > 0;
}

const isNameTaken = (e: unknown) => (e as { code?: string }).code === '23505';

export const actions = {
	save: async (event) => {
		const { group, playerId } = await requireAccess(event);
		const data = await event.request.formData();
		const form = new Form(data);
		const name = form.text('name', 'character name', 40);
		const timezone = form.timezone();
		const jobs = form.jobs();
		const free = form.free();
		const password = playerId ? '' : form.password('password', 'password', 6);
		if (form.problem) return fail(400, { problem: form.problem });
		const ping = data.has('has-ping') ? data.get('ping') === 'on' : null; // only when the page showed the choice
		try {
			if (playerId) {
				await query('UPDATE players SET name = $1, timezone = $2, jobs = $3, free = $4, ping = coalesce($6, ping) WHERE id = $5', [name, timezone, jobs, free, playerId, ping]);
			} else {
				const hash = await hashPassword(password);
				const id = await transaction(async (query) => {
					await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [group.id]);
					const [{ count }] = await query<{ count: number }>('SELECT count(*)::int AS count FROM players WHERE group_id = $1', [group.id]);
					if (count >= maxPlayers(group.size)) return null;
					const [row] = await query<{ id: string }>(
						'INSERT INTO players (group_id, name, password_hash, timezone, jobs, free) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
						[group.id, name, hash, timezone, jobs, free]
					);
					return row.id;
				});
				if (!id) return fail(409, { problem: 'This group is full.' });
				await remember(event, group.id, { playerId: id });
			}
		} catch (e) {
			if (isNameTaken(e)) return fail(409, { problem: 'Someone in this group already uses that name. If it is you, log in instead.' });
			throw e;
		}
		redirect(303, resolve('/g/[code]', { code: group.code }));
	},
	login: async (event) => {
		const { group } = await requireAccess(event);
		const data = await event.request.formData();
		const [player] = await query<{ id: string; password_hash: string }>(
			'SELECT id, password_hash FROM players WHERE id::text = $1 AND group_id = $2',
			[String(data.get('player')), group.id]
		);
		if (!player) return fail(400, { loginProblem: 'Choose your name.' });
		const { blocked, match } = await tryPassword(event, `player:${player.id}`, String(data.get('password') ?? ''), [player.password_hash]);
		if (blocked) return fail(429, { loginProblem: TOO_MANY });
		if (match < 0) return fail(400, { loginProblem: 'That password is not right. Your leader can reset it.' });
		await remember(event, group.id, { playerId: player.id });
		return { done: 'You are logged in.' };
	},
	password: async (event) => {
		const { playerId, session } = await requireAccess(event);
		if (!playerId) return fail(403, { passwordProblem: 'Log in first.' });
		const form = new Form(await event.request.formData());
		const password = form.password('password', 'password', 6);
		if (form.problem) return fail(400, { passwordProblem: form.problem });
		await query('UPDATE players SET password_hash = $1 WHERE id = $2', [await hashPassword(password), playerId]);
		await query('UPDATE memberships SET player_id = NULL WHERE player_id = $1 AND session_hash <> $2', [playerId, session]);
		return { done: 'Password changed. Other devices have to log in again.' };
	},
	remove: async (event) => {
		const { group, playerId } = await requireAccess(event);
		if (playerId) await query('DELETE FROM players WHERE id = $1', [playerId]);
		redirect(303, resolve('/g/[code]', { code: group.code }));
	},
	forget: async (event) => {
		const { group, session } = await requireAccess(event);
		await query('DELETE FROM memberships WHERE session_hash = $1 AND group_id = $2', [session, group.id]);
		redirect(303, resolve('/'));
	}
} satisfies Actions;
