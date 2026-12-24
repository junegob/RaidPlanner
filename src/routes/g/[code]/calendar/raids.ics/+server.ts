import { myEvents } from '#lib/server/dates.ts';
import { requireAccess } from '#lib/server/groups.ts';
import { calendarResponse } from '#lib/server/ics.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const { group, session } = await requireAccess(event);
	return calendarResponse(await myEvents(session, group.code));
};
