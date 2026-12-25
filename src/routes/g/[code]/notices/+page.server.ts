import { fail } from '@sveltejs/kit';
import { query, transaction } from '#lib/server/db.ts';
import { announce, plain } from '#lib/server/discord/posts.ts';
import { getHead, requireAccess, requirePermission } from '#lib/server/groups.ts';
import { Form } from '#lib/server/validate.ts';
import type { Actions, PageServerLoad } from './$types';

const MAX_NOTICES = 100;
const markSeen = (session: string, groupId: string) =>
	query('UPDATE memberships SET notices_seen_at = now() WHERE session_hash = $1 AND group_id = $2', [session, groupId]);

export const load = (async (event) => {
	const access = await requireAccess(event);
	const { group, session, isLeader, playerId, can } = access;
	const notices = await query<{ id: string; body: string; pinned: boolean; at: number; author: string | null; fresh: boolean }>(
		`SELECT n.id, n.body, n.pinned, (extract(epoch FROM n.created_at) * 1000)::float8 AS at, p.name AS author, n.created_at > m.notices_seen_at AS fresh
		 FROM notices n JOIN memberships m ON m.group_id = n.group_id AND m.session_hash = $2
		 LEFT JOIN players p ON p.id = n.author_id
		 WHERE n.group_id = $1 ORDER BY n.pinned DESC, n.created_at DESC`,
		[group.id, session]
	);
	if (notices.some((n) => n.fresh)) await markSeen(session, group.id);
	const { id: _, ...shown } = group;
	return { group: shown, head: await getHead(access), can, isLeader, playerId, notices };
}) satisfies PageServerLoad;

export const actions = {
	post: async (event) => {
		const { group, playerId, session } = await requirePermission(event, 'notices');
		const data = await event.request.formData();
		const form = new Form(data);
		const body = form.text('body', 'message', 1000);
		if (form.problem) return fail(400, { problem: form.problem });
		const pinned = data.get('pinned') === 'on';
		const posted = await transaction(async (query) => {
			await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [group.id]);
			const [{ count }] = await query<{ count: number }>('SELECT count(*)::int AS count FROM notices WHERE group_id = $1', [group.id]);
			if (count >= MAX_NOTICES) return false;
			if (pinned) await query('UPDATE notices SET pinned = false WHERE group_id = $1 AND pinned', [group.id]);
			await query('INSERT INTO notices (group_id, author_id, body, pinned) VALUES ($1, $2, $3, $4)', [group.id, playerId, body, pinned]);
			return true;
		});
		if (!posted) return fail(409, { problem: `A group can have up to ${MAX_NOTICES} notices. Delete old ones first.` });
		announce(group, async () => {
			const [author] = await query<{ name: string }>('SELECT name FROM players WHERE id = $1', [playerId]);
			return `**Notice${author ? ` from ${plain(author.name)}` : ''}**\n${plain(body)}`;
		});
		await markSeen(session, group.id); // your own notice is not news to you
		return { done: 'Notice posted.' };
	},
	pin: async (event) => {
		const { group } = await requirePermission(event, 'notices');
		const data = await event.request.formData();
		const pin = data.get('pin') === 'true';
		await transaction(async (query) => {
			await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [group.id]);
			await query('UPDATE notices SET pinned = false WHERE group_id = $1 AND pinned', [group.id]);
			if (pin) await query('UPDATE notices SET pinned = true WHERE group_id = $1 AND id::text = $2', [group.id, String(data.get('id'))]);
		});
		return { done: pin ? 'Notice pinned.' : 'Notice unpinned.' };
	},
	delete: async (event) => {
		const { group } = await requirePermission(event, 'notices');
		await query('DELETE FROM notices WHERE group_id = $1 AND id::text = $2', [group.id, String((await event.request.formData()).get('id'))]);
		return { done: 'Notice deleted.' };
	}
} satisfies Actions;
