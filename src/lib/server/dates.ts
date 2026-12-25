import { FILE_WEEKS, raidDates, type RaidChange, type RaidDate } from '#lib/calendar.ts';
import { jobName } from '#lib/jobs.ts';
import type { Pick } from '#lib/planner.ts';
import { query } from './db.ts';
import { RAID_EXTRAS } from './raid-extras.ts';
import type { CalendarEvent } from './ics.ts';

export interface MyDate extends RaidDate { key: string; code: string; group: string; minutes: number; job: string | null }

/** Raids of this browser's active groups, or of the one group in `code`, soonest first. */
export async function myDates(session: string | null, weeks: number, code: string | null = null): Promise<MyDate[]> {
	if (!session) return [];
	const raids = await query<{ id: string; code: string; group: string; timezone: string; start: number; minutes: number; picks: Pick[]; since: number; changes: RaidChange[]; player: string | null }>(
		`SELECT r.id, g.code, g.name AS "group", g.timezone, r.start_minute AS start, r.minutes, r.picks, m.player_id AS player, ${RAID_EXTRAS}
		 FROM memberships m JOIN groups g ON g.id = m.group_id JOIN raids r ON r.group_id = g.id
		 WHERE m.session_hash = $1 AND CASE WHEN $2::text IS NULL THEN g.active ELSE g.code = $2 END`,
		[session, code]
	);
	const now = Date.now();
	return raids
		.flatMap((r) =>
			raidDates(r, now, weeks).map((d) => ({
				...d,
				key: `${r.id}-${d.week}`,
				code: r.code,
				group: r.group,
				minutes: r.minutes,
				job: r.picks.find((p) => p.playerId === r.player)?.job ?? null
			}))
		)
		.sort((a, b) => a.instant - b.instant);
}

/** The calendar file leaves out cancelled dates. */
export const myEvents = async (session: string | null, code: string | null = null): Promise<CalendarEvent[]> =>
	(await myDates(session, FILE_WEEKS, code))
		.filter((d) => d.state !== 'cancelled')
		.map((d) => ({ id: d.key, title: `Raid: ${d.group}`, description: d.job ? `You play ${jobName(d.job)}` : '', start: d.instant, minutes: d.minutes }));
