import { nextMonday, occurrence } from './time.ts';

const DAY = 86_400_000;
/** A date can move at most this far, so that past weeks need not be searched forever. */
export const MOVE_DAYS = 14;
export const CALENDAR_WEEKS = 8;
export const FILE_WEEKS = 26;

export interface RaidChange {
	/** The Monday of the week the raid was planned in, as 2027-01-18. */
	week: string;
	/** Null means cancelled. */
	movedTo: number | null;
}
export interface RaidDate {
	week: string;
	instant: number;
	/** When it would have been without a change. */
	planned: number;
	state: 'planned' | 'moved' | 'cancelled';
}

/** The real dates of a weekly raid that are not over yet, for this week and `weeks` more. */
export function raidDates(
	raid: { start: number; minutes: number; timezone: string; since?: number; changes?: RaidChange[] },
	now: number,
	weeks: number
): RaidDate[] {
	const monday = nextMonday(now, raid.timezone);
	const dates: RaidDate[] = [];
	for (let w = -1 - MOVE_DAYS / 7; w < weeks; w++) {
		const week = new Date(monday + w * 7 * DAY).toISOString().slice(0, 10);
		const planned = occurrence(monday, raid.start, raid.timezone, w);
		if (raid.since && planned < raid.since) continue;
		const change = raid.changes?.find((c) => c.week === week);
		const instant = change?.movedTo ?? planned;
		if (instant + raid.minutes * 60_000 <= now) continue;
		dates.push({ week, instant, planned, state: !change ? 'planned' : change.movedTo === null ? 'cancelled' : 'moved' });
	}
	return dates.sort((a, b) => a.instant - b.instant);
}
