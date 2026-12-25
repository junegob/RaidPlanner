import { fail, type RequestEvent } from '@sveltejs/kit';
import { CALENDAR_WEEKS, MOVE_DAYS, raidDates } from '#lib/calendar.ts';
import { query } from '#lib/server/db.ts';
import { announce, when } from '#lib/server/discord/posts.ts';
import { getHead, getPlayers, getRaids, requireAccess, requirePermission, type Group } from '#lib/server/groups.ts';
import { fromLocalInput, isFree, isTimezone } from '#lib/time.ts';
import type { Actions, PageServerLoad } from './$types';

const MINUTE = 60_000;

export const load = (async (event) => {
	const access = await requireAccess(event);
	const { group, isLeader, playerId, can } = access;
	const now = Date.now();
	const [players, raids, head] = await Promise.all([getPlayers(group.id), getRaids(group.id), getHead(access)]);
	const dates = [];
	for (const raid of raids) {
		const party = raid.picks.map((p) => p.playerId);
		for (const date of raidDates({ ...raid, timezone: group.timezone }, now, CALENDAR_WEEKS)) {
			dates.push({
				...date,
				key: `${raid.id}-${date.week}`,
				raid: raid.id,
				minutes: raid.minutes,
				picks: raid.picks,
				busy: players.filter((p) => party.includes(p.id) && !isFree(p.free, p.timezone, date.instant, raid.minutes)).map((p) => p.id)
			});
		}
	}
	const { id: _, ...shown } = group;
	return {
		group: shown,
		head,
		can,
		isLeader,
		playerId,
		players: players.map(({ id, name }) => ({ id, name })),
		dates: dates.sort((a, b) => a.instant - b.instant),
		moveDays: MOVE_DAYS
	};
}) satisfies PageServerLoad;

/** The date a form is about, or null when it is over or its raid was removed. */
async function readDate(event: RequestEvent, group: Group) {
	const data = await event.request.formData();
	const raids = await getRaids(group.id);
	const raid = raids.find((r) => r.id === data.get('raid'));
	const date = raid && raidDates({ ...raid, timezone: group.timezone }, Date.now(), CALENDAR_WEEKS).find((d) => d.week === data.get('week'));
	return raid && date ? { data, raids, raid, date } : null;
}
const gone = () => fail(409, { problem: 'This date is no longer in the calendar. Reload the page.' });
const setChange = (raid: string, week: string, movedTo: number | null) =>
	query(
		`INSERT INTO raid_changes (raid_id, week, moved_to) VALUES ($1, $2, to_timestamp($3::float8 / 1000))
		 ON CONFLICT (raid_id, week) DO UPDATE SET moved_to = excluded.moved_to`,
		[raid, week, movedTo]
	);

export const actions = {
	cancel: async (event) => {
		const { group } = await requirePermission(event, 'calendar');
		const found = await readDate(event, group);
		if (!found) return gone();
		await setChange(found.raid.id, found.date.week, null);
		announce(group, `**Raid cancelled**\n${when(found.date.instant)} does not take place. The other weeks stay.`);
		return { done: 'This date is cancelled. The weekly raid stays.' };
	},
	restore: async (event) => {
		const { group } = await requirePermission(event, 'calendar');
		const found = await readDate(event, group);
		if (!found) return gone();
		await query('DELETE FROM raid_changes WHERE raid_id = $1 AND week = $2', [found.raid.id, found.date.week]);
		announce(group, `**Raid back at its usual time**\n${when(found.date.planned)}`);
		return { done: 'Back to the usual time.' };
	},
	move: async (event) => {
		const { group } = await requirePermission(event, 'calendar');
		const found = await readDate(event, group);
		if (!found) return gone();
		const { data, raids, raid, date } = found;
		const zone = String(data.get('zone'));
		const to = isTimezone(zone) ? fromLocalInput(String(data.get('to')), zone) : null;
		if (to === null || to % (15 * MINUTE)) return fail(400, { problem: 'Choose a date and a time in steps of 15 minutes.' });
		if (to <= Date.now()) return fail(400, { problem: 'That time is already over.' });
		if (Math.abs(to - date.planned) > MOVE_DAYS * 1440 * MINUTE) return fail(400, { problem: `A raid can move up to ${MOVE_DAYS} days.` });
		const clash = raids
			.flatMap((r) => raidDates({ ...r, timezone: group.timezone }, Date.now(), CALENDAR_WEEKS + MOVE_DAYS / 7).map((d) => ({ ...d, raid: r.id, minutes: r.minutes })))
			.some((d) => d.state !== 'cancelled' && !(d.raid === raid.id && d.week === date.week) && to < d.instant + d.minutes * MINUTE && d.instant < to + raid.minutes * MINUTE);
		if (clash) return fail(409, { problem: 'This group already has a raid at that time.' });
		if (to === date.planned) await query('DELETE FROM raid_changes WHERE raid_id = $1 AND week = $2', [raid.id, date.week]);
		else await setChange(raid.id, date.week, to);
		announce(group, `**Raid moved**\nFrom ${when(date.planned)} to ${when(to)}. Only this date changes.`);
		return { done: 'Raid moved. Only this date changes.' };
	}
} satisfies Actions;
