import { error, fail } from '@sveltejs/kit';
import { inLootOrder, type LootRule } from '#lib/loot.ts';
import { query, transaction, type Query } from '#lib/server/db.ts';
import { FIGHTS, TIER, readGear } from '#lib/server/gear.ts';
import { getHead, requireAccess, requireLeader } from '#lib/server/groups.ts';
import type { Actions, PageServerLoad } from './$types';

const getOrder = async (group: string, run: Query = query) =>
	inLootOrder(
		await run<{ id: string; name: string; job: string; position: number | null; account: string | null }>(
			`SELECT id, name, coalesce(locked_job, jobs[1]) AS job, loot_position AS position, gear_account AS account
			 FROM players WHERE group_id = $1 ORDER BY created_at, id`,
			[group]
		)
	);

export const load = (async (event) => {
	const access = await requireAccess(event);
	const { group, isLeader, playerId } = access;
	const { account } = event.locals;
	const [head, order, sheets, [{ rule }]] = await Promise.all([
		getHead(access),
		getOrder(group.id),
		query<{ id: string; data: unknown }>('SELECT p.id, s.data FROM players p JOIN sheets s ON s.account_id = p.gear_account WHERE p.group_id = $1', [group.id]),
		query<{ rule: LootRule }>('SELECT loot_rule AS rule FROM groups WHERE id = $1', [group.id])
	]);
	if (!head.gear) error(404, 'The gear page is not available yet.');
	const { id: _, ...shown } = group;
	return {
		group: shown, head, isLeader, playerId, rule, tier: TIER, fights: FIGHTS, signedIn: !!account,
		// Only what is still needed for the job played here. The rest of a sheet stays private.
		players: order.map(({ id, name, job, account }) => ({ id, name, job, shares: !!account, gear: readGear(sheets.find((s) => s.id === id)?.data, job) }))
	};
}) satisfies PageServerLoad;

export const actions = {
	share: async (event) => {
		const { playerId } = await requireAccess(event);
		const on = (await event.request.formData()).get('on') === 'yes';
		if (!playerId) return fail(403, { problem: 'Add your jobs and times first.' });
		if (on && !event.locals.account) return fail(401, { problem: 'Log in first.' });
		await query('UPDATE players SET gear_account = $1 WHERE id = $2', [on ? event.locals.account : null, playerId]);
		return { done: on ? 'The group now sees what you need.' : 'You no longer share your gear.' };
	},
	rule: async (event) => {
		const { group } = await requireLeader(event);
		const rule = (await event.request.formData()).get('rule');
		if (rule !== 'even' && rule !== 'order') return fail(400, { problem: 'Choose who comes first.' });
		await query('UPDATE groups SET loot_rule = $1 WHERE id = $2', [rule, group.id]);
		return {};
	},
	move: async (event) => {
		const { group } = await requireLeader(event);
		const data = await event.request.formData();
		await transaction(async (query) => {
			await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [group.id]);
			const ids = (await getOrder(group.id, query)).map((p) => p.id);
			const from = ids.indexOf(String(data.get('id')));
			const to = from + (data.get('to') === 'up' ? -1 : 1);
			if (from < 0 || to < 0 || to >= ids.length) return;
			[ids[from], ids[to]] = [ids[to], ids[from]];
			await query('UPDATE players p SET loot_position = o.n FROM unnest($1::uuid[]) WITH ORDINALITY AS o(id, n) WHERE p.id = o.id', [ids]);
		});
		return {};
	}
} satisfies Actions;
