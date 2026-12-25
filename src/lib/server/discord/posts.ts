import { raidDates, type RaidChange } from '../../calendar.ts';
import { duration } from '../../format.ts';
import { jobName } from '../../jobs.ts';
import type { Pick } from '../../planner.ts';
import { query } from '../db.ts';
import { RAID_EXTRAS } from '../raid-extras.ts';
import { unseal } from '../seal.ts';
import { DiscordError, botReady, discord, messages, page } from './api.ts';

const MINUTE = 60_000;

/** What people wrote must look the way they wrote it: no formatting, no pings. Links stay links, without a preview. */
export const plain = (text: string) =>
	text
		.split(/(https?:\/\/[^\s<>]+)/)
		.map((part, i) => (i % 2 ? `<${part}>` : part.replace(/[\\*_~`|>#\-[\]()<@]/g, '\\$&')))
		.join('');
/** Discord shows these in everyone's own time zone. */
export const when = (instant: number, style: 'F' | 'R' = 'F') => `<t:${Math.floor(instant / 1000)}:${style}>`;
const cut = (text: string) => (text.length > 1900 ? `${text.slice(0, 1900)}…` : text);

const button = (code: string) => ({ type: 1, components: [{ type: 2, style: 5, label: 'Open group', url: page(code) }] });
/** Only the people in `users` are pinged, whatever the text says. */
export const message = (content: string, code: string, users: string[] = []) => ({ content: cut(content), components: [button(code)], allowed_mentions: { parse: [], users }, flags: 4 });

/** Who plays what, and whom to ping. */
export async function lineup(picks: Pick[], ping: boolean) {
	const people = await query<{ id: string; name: string; discord: string | null }>(
		`SELECT p.id, p.name, CASE WHEN p.ping THEN
		   (SELECT i.subject FROM memberships m JOIN sessions s ON s.id_hash = m.session_hash JOIN identities i ON i.account_id = s.account_id AND i.provider = 'discord'
		    WHERE m.player_id = p.id ORDER BY i.subject LIMIT 1) END AS discord
		 FROM players p WHERE p.id = ANY($1::uuid[])`,
		[picks.map((p) => p.playerId)]
	);
	const users: string[] = [];
	const lines = picks.map(({ playerId, job }) => {
		const person = people.find((p) => p.id === playerId);
		const found = ping ? unseal(person?.discord) : null;
		if (found && !users.includes(found)) users.push(found);
		return `${jobName(job)}: ${person ? plain(person.name) : 'nobody'}${found ? ` <@${found}>` : ''}`;
	});
	return { text: lines.join('\n'), users };
}

/** Does something in a channel, and notes when that is not possible. Returns whether it is worth trying again. */
export async function attempt(channel: string, work: () => Promise<unknown>) {
	try {
		await work();
		await query('UPDATE discord_channels SET blocked = false WHERE channel_id = $1 AND blocked', [channel]);
		return false;
	} catch (e) {
		const code = e instanceof DiscordError ? e.code : null;
		if (code === 10003) await query('DELETE FROM discord_channels WHERE channel_id = $1', [channel]);
		else if (code === 50001 || code === 50013) await query('UPDATE discord_channels SET blocked = true WHERE channel_id = $1', [channel]);
		else {
			console.error('Discord post failed:', (e as Error).message);
			return true;
		}
		return false;
	}
}
const post = (channel: string, body: object) => attempt(channel, () => discord('POST', messages(channel), body));

/** Tells the group's channel, if it has one. Nobody has to wait for it, and it never fails the change itself. */
export function announce(group: { id: string; code: string }, text: string | (() => Promise<string>)) {
	if (!botReady()) return;
	void (async () => {
		const [row] = await query<{ channel_id: string }>('SELECT channel_id FROM discord_channels WHERE group_id = $1', [group.id]);
		if (row) await post(row.channel_id, message(typeof text === 'string' ? text : await text(), group.code));
	})().catch((e) => console.error('Discord post failed:', e.message));
}

interface Upcoming { id: string; start: number; minutes: number; timezone: string; since: number; changes: RaidChange[] }
/** The dates that should have had their reminder by now, and have not started. */
export const dueDates = (raid: Upcoming, remind: number, now: number) =>
	raidDates(raid, now, 2).filter((d) => d.state !== 'cancelled' && d.instant > now && d.instant - remind * MINUTE <= now);

async function remind() {
	const raids = await query<Upcoming & { code: string; channel: string; remind: number; picks: Pick[] }>(
		`SELECT r.id, r.start_minute AS start, r.minutes, r.picks, g.timezone, g.code, d.channel_id AS channel, d.remind_minutes AS remind, ${RAID_EXTRAS}
		 FROM discord_channels d JOIN groups g ON g.id = d.group_id JOIN raids r ON r.group_id = g.id
		 WHERE g.active AND d.remind_minutes IS NOT NULL AND NOT d.blocked`
	);
	for (const raid of raids) for (const date of dueDates(raid, raid.remind, Date.now())) {
		const key = [raid.id, date.instant];
		// Written down first: better no reminder than one every minute.
		const mine = await query('INSERT INTO reminders (raid_id, instant) VALUES ($1, to_timestamp($2::float8 / 1000)) ON CONFLICT DO NOTHING RETURNING 1', key);
		if (!mine.length) continue;
		const { text, users } = await lineup(raid.picks, true);
		const again = await post(raid.channel, message(`**Raid ${when(date.instant, 'R')}**\n${when(date.instant)}, ${duration(raid.minutes)}\n${text}`, raid.code, users));
		if (again) await query('DELETE FROM reminders WHERE raid_id = $1 AND instant = to_timestamp($2::float8 / 1000)', key);
	}
}

/** Reminders, and whatever else has to happen every minute. */
export function startReminders(also: () => Promise<void>, every = MINUTE) {
	let busy = false;
	setInterval(async () => {
		if (busy || !botReady()) return;
		busy = true;
		await remind().catch((e) => console.error('Reminders failed:', e.message));
		await also().catch((e) => console.error('Discord messages failed:', e.message));
		busy = false;
	}, every).unref();
}
