export interface CalendarEvent { id: string; title: string; description: string; start: number; minutes: number }

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
const escape = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

/** Lines can be up to 75 bytes; longer ones continue after a space. */
function fold(line: string) {
	const parts: string[] = [];
	let part = '';
	for (const char of line) {
		if (Buffer.byteLength(part + char) > 74) {
			parts.push(part);
			part = '';
		}
		part += char;
	}
	return [...parts, part].join('\r\n ');
}

/** One event per date, in UTC, so that moved dates and clock changes need no rules. */
export function calendarFile(events: CalendarEvent[], now: number) {
	const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//junegob.eu//Raid Planner//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
	for (const e of events) {
		lines.push(
			'BEGIN:VEVENT',
			`UID:${e.id}@raid-planner.junegob.eu`,
			`DTSTAMP:${stamp(now)}`,
			// A newer file replaces the events of an older one.
			`SEQUENCE:${Math.floor(now / 60_000)}`,
			`DTSTART:${stamp(e.start)}`,
			`DTEND:${stamp(e.start + e.minutes * 60_000)}`,
			`SUMMARY:${escape(e.title)}`,
			...(e.description ? [`DESCRIPTION:${escape(e.description)}`] : []),
			'END:VEVENT'
		);
	}
	return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}

export const calendarResponse = (events: CalendarEvent[]) =>
	new Response(calendarFile(events, Date.now()), {
		headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="raids.ics"' }
	});
