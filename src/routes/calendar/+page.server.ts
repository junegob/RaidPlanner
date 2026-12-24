import { CALENDAR_WEEKS } from '#lib/calendar.ts';
import { myDates } from '#lib/server/dates.ts';
import { getConflicts } from '#lib/server/groups.ts';
import type { PageServerLoad } from './$types';

export const load = (async ({ locals }) => {
	const [dates, conflicts] = await Promise.all([myDates(locals.session, CALENDAR_WEEKS), getConflicts(locals.session)]);
	return { dates, conflicts };
}) satisfies PageServerLoad;
