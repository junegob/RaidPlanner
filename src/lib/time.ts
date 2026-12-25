/** Weekly times are wall-clock times in a time zone. Day 0 is Monday. */
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const STEP = 30;
export const SLOTS_PER_DAY = 1440 / STEP;
export const SLOTS = 7 * SLOTS_PER_DAY;
export const WEEK_MINUTES = 7 * 1440;
const MINUTE = 60_000;
const DAY_MS = 1440 * MINUTE;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string) {
	let f = formatters.get(tz);
	if (!f) {
		f = new Intl.DateTimeFormat('en-US', {
			timeZone: tz,
			hourCycle: 'h23',
			year: 'numeric',
			month: 'numeric',
			day: 'numeric',
			hour: 'numeric',
			minute: 'numeric'
		});
		formatters.set(tz, f);
	}
	return f;
}

export function isTimezone(tz: string) {
	if (!tz || tz.length > 64) return false;
	try {
		formatter(tz);
		return true;
	} catch {
		return false;
	}
}

/** The wall clock in `tz`, written as if it were UTC so it can be calculated with. */
function wall(instant: number, tz: string) {
	const p: Record<string, number> = {};
	for (const { type, value } of formatter(tz).formatToParts(instant)) p[type] = Number(value);
	return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}

export const offsetAt = (instant: number, tz: string) =>
	(wall(instant, tz) - Math.floor(instant / MINUTE) * MINUTE) / MINUTE;

const weekday = (ms: number) => (new Date(ms).getUTCDay() + 6) % 7;

/** Minute of the week (0 is Monday 00:00) shown on a clock in `tz`. */
export function weekMinute(instant: number, tz: string) {
	const w = wall(instant, tz);
	return weekday(w) * 1440 + (w % DAY_MS) / MINUTE;
}

/** Turns a wall-clock value into an instant. Times skipped by a clock change move forward. */
export function toInstant(wallMs: number, tz: string) {
	const first = wallMs - offsetAt(wallMs, tz) * MINUTE;
	const second = wallMs - offsetAt(first, tz) * MINUTE;
	if (wall(second, tz) === wallMs) return second;
	return Math.max(first, second);
}

/** Midnight on Monday of the week after `now`, as a wall-clock value in `tz`. */
export function nextMonday(now: number, tz: string) {
	const w = wall(now, tz);
	return w - (w % DAY_MS) + (7 - weekday(w)) * DAY_MS;
}

/** The instant of a weekly time in the week starting at `monday` (from `nextMonday`). */
export const occurrence = (monday: number, minuteOfWeek: number, tz: string, weeks = 0) =>
	toInstant(monday + weeks * 7 * DAY_MS + minuteOfWeek * MINUTE, tz);

/** Is the player free for the whole period? `free` has one 0/1 per half hour in their own zone. */
export function isFree(free: string, tz: string, start: number, minutes: number) {
	// Some zones are 15 or 45 minutes off, so check every quarter of an hour.
	for (let m = 0; m < minutes; m += 15) {
		if (free[Math.floor(weekMinute(start + m * MINUTE, tz) / STEP)] !== '1') return false;
	}
	return true;
}

export const hhmm = (minute: number) => {
	const m = ((minute % 1440) + 1440) % 1440;
	return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export const describeWeekMinute = (minute: number) =>
	`${DAYS[Math.floor(minute / 1440) % 7]} ${hhmm(minute)}`;

export const describeInstant = (instant: number, tz: string) =>
	describeWeekMinute(weekMinute(instant, tz));

/** Like "Tue 19 Jan". */
export const describeDay = (instant: number, tz: string) =>
	new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(instant).replace(',', '');

/** The value of a `datetime-local` field. */
export const localInput = (instant: number, tz: string) => new Date(wall(instant, tz)).toISOString().slice(0, 16);
export function fromLocalInput(value: string, tz: string) {
	const ms = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) ? Date.parse(`${value}Z`) : NaN;
	return Number.isNaN(ms) ? null : toInstant(ms, tz);
}

export const describeDate = (instant: number, tz: string) =>
	new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'long', year: 'numeric' }).format(instant);

/** `free` with a period on some days set to free or not. A period that ends before it starts goes on after midnight. */
export function markFree(free: string, days: number[], from: number, to: number, on: boolean) {
	const start = from / STEP;
	const end = to / STEP + (to <= from ? SLOTS_PER_DAY : 0);
	const slots = [...free];
	for (const day of days) for (let s = start; s < end; s++) slots[(day * SLOTS_PER_DAY + s) % SLOTS] = on ? '1' : '0';
	return slots.join('');
}

/** Like "Tuesday 19:00–23:00", one period per line. */
export function describeFree(free: string) {
	if (!free.includes('0')) return 'Always';
	const lines: string[] = [];
	for (let s = 0; s < SLOTS; s++) {
		if (free[s] !== '1' || free[(s + SLOTS - 1) % SLOTS] === '1') continue;
		let end = s;
		while (free[end % SLOTS] === '1') end++;
		const last = (end * STEP) % WEEK_MINUTES;
		lines.push(`${describeWeekMinute(s * STEP)}–${end - s > SLOTS_PER_DAY ? describeWeekMinute(last) : hhmm(last)}`);
	}
	return lines.join('\n');
}
