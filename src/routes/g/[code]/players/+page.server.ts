import { fail } from '@sveltejs/kit';
import { query } from '#lib/server/db.ts';
import { getChannel, getHead, getPlayers, requireAccess, requirePermission } from '#lib/server/groups.ts';
import { isJob } from '#lib/jobs.ts';
import { maxPlayers } from '#lib/planner.ts';
import type { Actions, PageServerLoad } from './$types';

export const load = (async (event) => {
	const access = await requireAccess(event);
	const { group, isLeader, playerId, can } = access;
	const [players, head, channel] = await Promise.all([getPlayers(group.id), getHead(access), getChannel(group.id)]);
	const { id: _, ...shown } = group;
	return {
		group: shown,
		head,
		channel,
		can,
		isLeader,
		playerId,
		maxPlayers: maxPlayers(group.size),
		// Other players' free times stay on the server.
		players: players.map(({ id, name, jobs, lockedJob, alwaysIn }) => ({ id, name, jobs, lockedJob, alwaysIn }))
	};
}) satisfies PageServerLoad;

export const actions = {
	default: async (event) => {
		const { group } = await requirePermission(event, 'lineup');
		const data = await event.request.formData();
		const locked = String(data.get('locked') ?? '');
		if (locked && !isJob(locked)) return fail(400, { problem: 'Choose a job from the list.' });
		await query(
			`UPDATE players SET locked_job = CASE WHEN $1 = '' OR $1 = ANY(jobs) OR $1 = locked_job THEN nullif($1, '') ELSE locked_job END, always_in = $2
			 WHERE id::text = $3 AND group_id = $4`,
			[locked, data.get('always') === 'on', String(data.get('id')), group.id]
		);
		return { done: 'Player saved. Raids you already confirmed do not change.' };
	}
} satisfies Actions;
