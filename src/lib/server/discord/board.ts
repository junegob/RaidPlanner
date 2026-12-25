import { createHash } from 'node:crypto';
import { raidDates } from '../../calendar.ts';
import { duration } from '../../format.ts';
import { jobName } from '../../jobs.ts';
import { query } from '../db.ts';
import { getPlayers, getRaids } from '../groups.ts';
import { seal } from '../seal.ts';
import { DiscordError, TERMS, botReady, discord, messages, page } from './api.ts';
import { attempt, plain, when } from './posts.ts';

const UNKNOWN_MESSAGE = 10008;
interface Row {
	channel: string; message: string | null; hash: string | null;
	id: string; code: string; name: string; size: number; minutes: number; min: number; max: number; timezone: string; active: boolean;
}

/** One thing at a time for each key, in order. */
const queues = new Map<string, Promise<unknown>>();
export function inTurn<T>(key: string, work: () => Promise<T>): Promise<T> {
	const turn = (queues.get(key) ?? Promise.resolve()).then(work, work);
	queues.set(key, turn);
	const done = () => void (queues.get(key) === turn && queues.delete(key));
	turn.then(done, done);
	return turn;
}

async function content(g: Row) {
	const [players, raids] = await Promise.all([getPlayers(g.id), getRaids(g.id)]);
	const jobs = (all: string[]) => all.slice(0, 3).map(jobName).join(', ') + (all.length > 3 ? ` and ${all.length - 3} more` : '');
	const people = players.map((p) => `${plain(p.name)}: ${jobs(p.jobs)}${p.free.includes('1') ? '' : ' (no times yet)'}`);
	const next = raids
		.flatMap((r) => raidDates({ ...r, timezone: g.timezone }, Date.now(), 3).filter((d) => d.state !== 'cancelled').slice(0, 1))
		.map((d) => d.instant)
		.sort((a, b) => a - b);
	const end = `\n\nPress Join, or stay in Discord and use \`/raid join\`.\n${TERMS}`;
	const text = [
		`**${plain(g.name)}**${g.active ? '' : ' (paused)'}`,
		`${g.size} players, ${duration(g.minutes)}, ${g.min === g.max ? g.max : `${g.min} to ${g.max}`} per week, ${g.timezone}`,
		`\n**Players: ${players.length < g.size ? `${players.length} of ${g.size}` : players.length}**`,
		people.join('\n') || 'Nobody yet.',
		`\n**Next raids**`,
		next.map((t) => when(t)).join('\n') || 'None confirmed yet.'
	].join('\n');
	return {
		content: text.slice(0, 2000 - end.length) + end,
		allowed_mentions: { parse: [] },
		components: [{ type: 1, components: [{ type: 2, style: 1, label: 'Join', custom_id: 'join' }, { type: 2, style: 5, label: 'Open group', url: page(g.code) }] }]
	};
}

/** Brings the message of a channel up to date, or of all channels. Posts it again if someone deleted it, but only when asked to `repost`. */
export async function updateBoards(only?: string, repost = false) {
	if (!botReady()) return;
	const rows = await query<{ channel: string }>('SELECT channel_id AS channel FROM discord_channels WHERE NOT blocked AND ($1::text IS NULL OR channel_id = $1)', [only ?? null]);
	for (const { channel } of rows) await inTurn(channel, () => update(channel, repost));
}

async function update(channel: string, repost: boolean) {
	const [row] = await query<Row>(
		`SELECT d.channel_id AS channel, d.message_id AS message, d.message_hash AS hash, g.id, g.code, g.name, g.size, g.raid_minutes AS minutes,
		        g.raids_per_week_min AS min, g.raids_per_week AS max, g.timezone, g.active
		 FROM discord_channels d JOIN groups g ON g.id = d.group_id WHERE d.channel_id = $1`,
		[channel]
	);
	if (!row) return;
	const body = await content(row);
	const hash = createHash('sha256').update(JSON.stringify(body)).digest('hex');
	if (hash === row.hash && !repost) return;
	await attempt(channel, async () => {
		let message = row.message;
		if (message) {
			try {
				await discord('PATCH', messages(channel, message), body);
			} catch (e) {
				if (!(e instanceof DiscordError && e.code === UNKNOWN_MESSAGE)) throw e;
				message = null;
			}
		}
		// Someone who deletes the message does not want it back until the next setup.
		if (!message && (repost || !row.message)) message = seal((await discord<{ id: string }>('POST', messages(channel), body)).id);
		await query('UPDATE discord_channels SET message_id = coalesce($2, message_id), message_hash = $3 WHERE channel_id = $1 AND group_id = $4', [channel, message, hash, row.id]);
	});
}

/** Stops using the channel of a group, and says so in its message. Returns whether there was one. */
export async function closeBoard(group: { id: string; name: string }) {
	const [row] = await query<{ channel: string; message: string | null }>('DELETE FROM discord_channels WHERE group_id = $1 RETURNING channel_id AS channel, message_id AS message', [group.id]);
	if (row?.message && botReady()) {
		void inTurn(row.channel, () => discord('PATCH', messages(row.channel, row.message!), { content: `**${plain(group.name)}** is closed in this channel.`, components: [], allowed_mentions: { parse: [] } })).catch((e) =>
			console.error('Discord message not closed:', e.message)
		);
	}
	return !!row;
}
