import { fail } from '@sveltejs/kit';
import { query, transaction } from '#lib/server/db.ts';
import { getHead, requireAccess, requirePermission } from '#lib/server/groups.ts';
import { Form } from '#lib/server/validate.ts';
import type { Actions, PageServerLoad } from './$types';

const MAX_STRATS = 40;

export const load = (async (event) => {
	const access = await requireAccess(event);
	const { group, isLeader, playerId, can } = access;
	const [strats, head] = await Promise.all([
		query<{ id: string; title: string; url: string }>('SELECT id, title, url FROM strats WHERE group_id = $1 ORDER BY position, id', [group.id]),
		getHead(access)
	]);
	const { id: _, ...shown } = group;
	return { group: shown, head, can, isLeader, playerId, strats };
}) satisfies PageServerLoad;

export const actions = {
	create: async (event) => {
		const { group } = await requirePermission(event, 'strats');
		const form = new Form(await event.request.formData());
		const title = form.text('title', 'name', 80);
		const url = form.link('url');
		if (form.problem) return fail(400, { problem: form.problem });
		const added = await transaction(async (query) => {
			await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [group.id]);
			const [{ count }] = await query<{ count: number }>('SELECT count(*)::int AS count FROM strats WHERE group_id = $1', [group.id]);
			if (count >= MAX_STRATS) return false;
			await query('INSERT INTO strats (group_id, title, url, position) VALUES ($1, $2, $3, (SELECT coalesce(max(position), 0) + 1 FROM strats WHERE group_id = $1))', [group.id, title, url]);
			return true;
		});
		if (!added) return fail(409, { problem: `A group can have up to ${MAX_STRATS} strats.` });
		return { done: 'Strat added.' };
	},
	move: async (event) => {
		const { group } = await requirePermission(event, 'strats');
		const data = await event.request.formData();
		await transaction(async (query) => {
			await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [group.id]);
			const ids = (await query<{ id: string }>('SELECT id FROM strats WHERE group_id = $1 ORDER BY position, id', [group.id])).map((s) => s.id);
			const from = ids.indexOf(String(data.get('id')));
			const to = from + (data.get('to') === 'up' ? -1 : 1);
			if (from < 0 || to < 0 || to >= ids.length) return;
			[ids[from], ids[to]] = [ids[to], ids[from]];
			await query('UPDATE strats s SET position = o.n FROM unnest($1::uuid[]) WITH ORDINALITY AS o(id, n) WHERE s.id = o.id', [ids]);
		});
		return {};
	},
	delete: async (event) => {
		const { group } = await requirePermission(event, 'strats');
		await query('DELETE FROM strats WHERE group_id = $1 AND id::text = $2', [group.id, String((await event.request.formData()).get('id'))]);
		return { done: 'Strat deleted.' };
	}
} satisfies Actions;
