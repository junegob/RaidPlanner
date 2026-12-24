import { myEvents } from '#lib/server/dates.ts';
import { calendarResponse } from '#lib/server/ics.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => calendarResponse(await myEvents(locals.session));
