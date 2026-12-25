import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { query } from '#lib/server/db.ts';
import { TOO_MANY, findGroup, isMember, remember, tryPassword } from '#lib/server/groups.ts';
import { spendInvite } from '#lib/server/invites.ts';
import { unknownPlayerHash } from '#lib/server/passwords.ts';
import type { Actions, PageServerLoad } from './$types';

const enter = (code: string) => redirect(303, resolve('/g/[code]', { code }));

export const load = (async (event) => {
	const group = await findGroup(event.params.code);
	// Someone who is already in should not use up an invite.
	if (await isMember(event, group.id)) enter(group.code);
	return { name: group.name, code: group.code, hasPassword: !!group.join_hash };
}) satisfies PageServerLoad;

async function read(event: RequestEvent) {
	const [group, data] = await Promise.all([findGroup(event.params.code!), event.request.formData()]);
	return { group, field: (name: string) => String(data.get(name) ?? '') };
}

export const actions = {
	password: async (event) => {
		const { group, field } = await read(event);
		const hashes = [group.leader_hash, ...(group.join_hash ? [group.join_hash] : [])];
		const { blocked, match } = await tryPassword(event, `group:${group.id}`, field('password'), hashes);
		if (blocked) return fail(429, { problem: TOO_MANY });
		if (match < 0) return fail(400, { problem: 'That password is not right.' });
		await remember(event, group.id, { leader: match === 0 });
		enter(group.code);
	},
	invite: async (event) => {
		const { group, field } = await read(event);
		if (await isMember(event, group.id)) enter(group.code);
		if (!(await spendInvite(group.id, field('invite')))) {
			return fail(400, { problem: 'This invite link was already used, has expired or was cancelled. Ask your leader for a new one.' });
		}
		await remember(event, group.id);
		enter(group.code);
	},
	/** Players can come back on another device without a new invite. */
	player: async (event) => {
		const { group, field } = await read(event);
		const [player] = await query<{ id: string; password_hash: string }>(
			'SELECT id, password_hash FROM players WHERE group_id = $1 AND lower(name) = lower($2)',
			[group.id, field('name').trim()]
		);
		// Unknown names take just as long and get the same answer, so nobody can find out who is in the group.
		const { blocked, match } = await tryPassword(event, `return:${group.id}`, field('password'), [player?.password_hash ?? unknownPlayerHash]);
		if (blocked) return fail(429, { problem: TOO_MANY });
		if (!player || match < 0) return fail(400, { problem: 'That name and password do not match. Your leader can reset your password.' });
		await remember(event, group.id, { playerId: player.id });
		enter(group.code);
	}
} satisfies Actions;
