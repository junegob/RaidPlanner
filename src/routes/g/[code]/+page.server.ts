import { fail } from '@sveltejs/kit';
import { transaction, query } from '#lib/server/db.ts';
import { announce, lineup, when } from '#lib/server/discord/posts.ts';
import { getConflicts, getHead, getPlayers, getRaids, requireAccess, requirePermission } from '#lib/server/groups.ts';
import { cachedPlan } from '#lib/server/plan-cache.ts';
import { lineupProblem, overlaps, raidHealth, type Pick } from '#lib/planner.ts';
import { describeWeekMinute, nextMonday, occurrence } from '#lib/time.ts';
import type { Actions, PageServerLoad } from './$types';

export const load = (async (event) => {
	const access = await requireAccess(event);
	const { group, isLeader, playerId, session, can } = access;
	const now = Date.now();
	const [players, raids, head, conflicts, [pinned]] = await Promise.all([
		getPlayers(group.id),
		getRaids(group.id),
		getHead(access),
		getConflicts(session),
		query<{ body: string }>('SELECT body FROM notices WHERE group_id = $1 AND pinned', [group.id])
	]);
	const plan = group.active
		? await cachedPlan({
				size: group.size,
				minutes: group.raid_minutes,
				perWeekMin: group.raids_per_week_min,
				perWeekMax: group.raids_per_week,
				timezone: group.timezone,
				players,
				confirmed: raids.map(({ start, minutes, picks }) => ({ start, minutes, picks })),
				now
			})
		: null;
	const monday = nextMonday(now, group.timezone);
	const { id: _, ...shown } = group;
	return {
		group: shown,
		head,
		can,
		isLeader,
		playerId,
		pinned: pinned?.body ?? null,
		// Other players' free times stay on the server.
		players: players.map(({ id, name }) => ({ id, name })),
		raids: raids.map((r) => ({
			id: r.id,
			start: r.start,
			minutes: r.minutes,
			picks: r.picks,
			instant: occurrence(monday, r.start, group.timezone),
			health: raidHealth(r, group.timezone, players, now)
		})),
		conflicts: conflicts.filter((c) => c.groups.some((g) => g.code === group.code)),
		plan
	};
}) satisfies PageServerLoad;

function parseRaids(text: unknown): { start: number; picks: Pick[] }[] | null {
	try {
		const raids: unknown = JSON.parse(String(text));
		if (!Array.isArray(raids) || !raids.length || raids.length > 7) return null;
		return raids.map((r) => {
			if (!Array.isArray(r.picks) || r.picks.length > 8) throw new Error();
			return {
				start: Number(r.start),
				picks: r.picks.map((p: Pick) => ({ playerId: String(p.playerId), job: String(p.job) }))
			};
		});
	} catch {
		return null;
	}
}

export const actions = {
	confirm: async (event) => {
		const { group } = await requirePermission(event, 'lineup');
		const raids = parseRaids((await event.request.formData()).get('raids'));
		if (!raids) return fail(400, { problem: 'Reload the page and try again.' });
		const problem = await transaction(async (query) => {
			await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [group.id]);
			const players = await getPlayers(group.id, query);
			const taken = await query<{ start: number; minutes: number }>('SELECT start_minute AS start, minutes FROM raids WHERE group_id = $1', [group.id]);
			for (const { start, picks } of raids) {
				const raid = { start, minutes: group.raid_minutes, picks };
				const wrong = lineupProblem(raid, group.size, group.timezone, players, Date.now());
				if (wrong) return `${wrong} Check the new suggestions.`;
				if (taken.some((t) => overlaps(t, raid))) return 'That overlaps a raid you already confirmed.';
				taken.push(raid);
			}
			if (taken.length > 14) return 'This group already has too many confirmed raids.';
			for (const { start, picks } of raids) {
				await query('INSERT INTO raids (group_id, start_minute, minutes, picks) VALUES ($1, $2, $3, $4)', [group.id, start, group.raid_minutes, JSON.stringify(picks)]);
			}
			return null;
		});
		if (problem) return fail(409, { problem });
		announce(group, async () => {
			const monday = nextMonday(Date.now(), group.timezone);
			const parts = await Promise.all(raids.map(async (r) => `**Raid confirmed**\nEvery week, first on ${when([-1, 0].map((w) => occurrence(monday, r.start, group.timezone, w)).find((t) => t > Date.now())!)}\n${(await lineup(r.picks, false)).text}`));
			return parts.join('\n\n');
		});
		return { done: raids.length > 1 ? 'Raids confirmed.' : 'Raid confirmed.' };
	},
	cancel: async (event) => {
		const { group } = await requirePermission(event, 'lineup');
		const id = String((await event.request.formData()).get('id'));
		const [gone] = await query<{ start: number }>('DELETE FROM raids WHERE id::text = $1 AND group_id = $2 RETURNING start_minute AS start', [id, group.id]);
		if (gone) announce(group, `**Raid removed**\nThe weekly raid on ${describeWeekMinute(gone.start)} (${group.timezone}) is off the schedule.`);
		return { done: 'Raid removed from the schedule.' };
	}
} satisfies Actions;
