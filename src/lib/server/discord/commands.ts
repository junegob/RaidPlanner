import { duration } from '../../format.ts';
import { raidDates } from '../../calendar.ts';
import { JOBS, isJob, jobName } from '../../jobs.ts';
import { maxPlayers } from '../../planner.ts';
import { DAYS, SLOTS, describeFree, isTimezone, markFree } from '../../time.ts';
import { query, transaction } from '../db.ts';
import { enterGroup, getRaids, insertGroup, type Group } from '../groups.ts';
import { createInvites } from '../invites.ts';
import { countAttempt, isBlocked } from '../limits.ts';
import { avatarName } from '../avatars.ts';
import { seal, sealIf, unseal } from '../seal.ts';
import { unknownPlayerHash } from '../passwords.ts';
import { accountOf, sessionOf } from '../sessions.ts';
import { Form, RAID_MINUTES } from '../validate.ts';
import { ZONES } from '../zones.ts';
import { SITE, TERMS, page } from './api.ts';
import { closeBoard, inTurn, updateBoards } from './board.ts';
import { lineup, plain, when } from './posts.ts';

const HOUR = 3_600_000;
const [TEXT, NUMBER, SUB] = [3, 4, 1];
const MANAGE_CHANNELS = 16n;

// ---- What Discord shows ----
const sub = (name: string, description: string, options: object[] = []) => ({ type: SUB, name, description, options });
const text = (name: string, description: string, more: object = {}) => ({ type: TEXT, name, description, required: true, ...more });
const number = (name: string, description: string, choices: { name: string; value: number }[]) => ({ type: NUMBER, name, description, required: true, choices });
const RANKS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const jobChoices = JOBS.map((j) => ({ name: j.name, value: j.id }));
const jobOptions = RANKS.map((name, i) => text(name, i ? `Your ${name} choice` : 'Your favourite job', { required: !i, choices: jobChoices }));
const DAY_SETS: Record<string, number[]> = { ...Object.fromEntries(DAYS.map((d, i) => [d, [i]])), 'Every day': [0, 1, 2, 3, 4, 5, 6], 'Monday to Friday': [0, 1, 2, 3, 4], 'Saturday and Sunday': [5, 6] };
const hourOptions = [
	text('day', 'Which day of the week', { choices: Object.keys(DAY_SETS).map((d) => ({ name: d, value: d })) }),
	text('from', 'For example 19:00', { autocomplete: true }),
	text('to', 'For example 23:00. Can be after midnight', { autocomplete: true })
];
const zone = (required: boolean) => text('timezone', 'Type a city, for example Rome', { required, autocomplete: true });

export const COMMANDS = [
	{
		name: 'raid-setup', description: 'Raid Planner for this channel', default_member_permissions: String(MANAGE_CHANNELS), contexts: [0], integration_types: [0],
		options: [
			sub('create', 'Create a group for this channel. You agree to junegob.eu/terms.html and privacy.html', [
				text('name', 'Name of the group', { max_length: 60 }),
				number('size', 'Players per raid', [{ name: '8 players', value: 8 }, { name: '4 players', value: 4 }]),
				number('length', 'How long a raid lasts', RAID_MINUTES.map((m) => ({ name: duration(m), value: m }))),
				number('raids', 'Raids per week', [1, 2, 3, 4, 5, 6, 7].map((n) => ({ name: String(n), value: n }))),
				zone(true)
			]),
			sub('connect', 'Use a group you already lead in this channel', [text('group', 'Which group', { autocomplete: true })]),
			sub('reset', 'Start over: removes all players and raids of this group'),
			sub('close', 'Stop using this channel. The group stays on the website')
		]
	},
	{
		name: 'raid', description: 'Your raids in this channel', contexts: [0], integration_types: [0],
		options: [
			sub('join', 'Join the group of this channel. You agree to junegob.eu/terms.html and privacy.html', [text('character', 'Your character name', { max_length: 40 }), jobOptions[0], zone(false), ...jobOptions.slice(1)]),
			sub('jobs', 'Change the jobs you can play, favourite first', jobOptions),
			sub('free', 'Add times when you are free every week', hourOptions),
			sub('busy', 'Take times away again', hourOptions),
			sub('hours', 'See your jobs and times, or change your time zone', [zone(false)]),
			sub('dates', 'The next raids')
		]
	}
];

// ---- What Discord sends ----
interface Option { name: string; value?: string | number; focused?: boolean; options?: Option[] }
export interface Interaction {
	type: number;
	guild_id?: string;
	channel?: { id: string; name?: string };
	member?: { user: { id: string; username: string; avatar: string | null }; permissions: string };
	app_permissions?: string;
	data?: { name?: string; custom_id?: string; options?: Option[] };
}
/** Only the person who asked sees this. */
const say = (content: string) => ({ type: 4, data: { content, flags: 64 | 4, allowed_mentions: { parse: [] } } });
const choices = (list: { name: string; value: string }[]) => ({ type: 8, data: { choices: list.slice(0, 25) } });

/** Something the person can fix. */
class Problem extends Error {}

type Here = Pick<Group, 'id' | 'code' | 'name' | 'size' | 'timezone' | 'raid_minutes'>;
interface Me { id: string; name: string; timezone: string; jobs: string[]; free: string }

async function groupOf(channel: string): Promise<Here> {
	const [group] = await query<Here>('SELECT g.id, g.code, g.name, g.size, g.timezone, g.raid_minutes FROM discord_channels d JOIN groups g ON g.id = d.group_id WHERE d.channel_id = $1', [channel]);
	if (!group) throw new Problem('This channel has no group yet. Someone who manages it can use `/raid-setup`.');
	return group;
}
async function playerOf(account: string | null, group: Here): Promise<Me> {
	const [me] = account
		? await query<Me>('SELECT p.id, p.name, p.timezone, p.jobs, p.free FROM memberships m JOIN players p ON p.id = m.player_id WHERE m.session_hash = $1 AND m.group_id = $2', [sessionOf(account), group.id])
		: [];
	if (!me) throw new Problem(`You are not in ${plain(group.name)} yet. Use \`/raid join\`.\nIf you joined on the website, open <${page(group.code)}> and log in there with Discord.`);
	await query('UPDATE groups SET last_used_at = now() WHERE id = $1', [group.id]);
	return me;
}
const led = (account: string | null) =>
	account
		? query<{ id: string; code: string; name: string }>('SELECT g.id, g.code, g.name FROM memberships m JOIN groups g ON g.id = m.group_id WHERE m.session_hash = $1 AND m.is_leader ORDER BY lower(g.name)', [sessionOf(account)])
		: Promise.resolve([]);

/** Checks a value the same way as the website does. */
function checked<T>(values: Record<string, string>, read: (form: Form) => T): T {
	const data = new FormData();
	for (const [k, v] of Object.entries(values)) data.set(k, v);
	const form = new Form(data);
	const value = read(form);
	if (form.problem) throw new Problem(form.problem);
	return value;
}
const halfHour = (value: string) => {
	const m = /^(\d{1,2})(?::([03])0)?$/.exec(value.trim());
	if (!m || Number(m[1]) > 24 || (m[1] === '24' && m[2] === '3')) throw new Problem('Write times in half hours, like 19:00 or 19:30.');
	return (Number(m[1]) * 60 + (m[2] === '3' ? 30 : 0)) % 1440;
};
const zoneFrom = (value: string) => {
	if (!isTimezone(value)) throw new Problem('Choose a time zone from the list, for example Europe/Rome.');
	return value;
};
const jobsText = (jobs: string[]) => jobs.map(jobName).join(', ');
const hoursText = (me: { free: string; timezone: string }) => `${describeFree(me.free) || 'No times yet. Add some with `/raid free`.'}\nTime zone: ${me.timezone}`;

async function mustLead(group: Here, account: string | null) {
	if (!(await led(account)).some((g) => g.id === group.id)) throw new Problem('Only a leader of this group can reset it.');
}
/** Empties a group. Only its leaders stay in. */
async function reset(group: Here, account: string | null) {
	await mustLead(group, account);
	await transaction(async (query) => {
		await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [group.id]);
		await query('DELETE FROM memberships WHERE group_id = $1 AND NOT is_leader', [group.id]);
		for (const table of ['raids', 'players', 'invites']) await query(`DELETE FROM ${table} WHERE group_id = $1`, [group.id]);
	});
}

async function connect(group: { id: string; name: string }, channel: { id: string; name: string }) {
	const [old] = await query<{ channel: string }>('SELECT channel_id AS channel FROM discord_channels WHERE group_id = $1', [group.id]);
	if (old && old.channel !== channel.id) await closeBoard(group); // it moves here
	await query('INSERT INTO discord_channels (group_id, channel_id, channel_name) VALUES ($1, $2, $3) ON CONFLICT (group_id) DO UPDATE SET channel_name = $3', [group.id, channel.id, channel.name]);
}

/** Answers a command or button, and then brings the group's message up to date. */
export async function answer(event: Interaction) {
	const result = await handle(event);
	if (event.type === 2 && event.channel && event.data?.name === 'raid') void updateBoards(seal(event.channel.id)).catch((e) => console.error('Discord messages failed:', e.message));
	return result;
}

async function handle(event: Interaction): Promise<object> {
	const { member, data } = event;
	if (!event.channel || !member || !data) return say('This only works in a channel of a server.');
	const { user } = member;
	// From here on both are encrypted, the way the database has them.
	const channel = { id: seal(event.channel.id), name: seal((event.channel.name ?? 'channel').slice(0, 100)) };
	const who = { provider: 'discord' as const, subject: seal(user.id), name: seal(user.username.slice(0, 80)), avatar: sealIf(avatarName(user.avatar)) };
	const [command] = data.options ?? [];
	const options = Object.fromEntries((command?.options ?? []).map((o) => [o.name, String(o.value ?? '')]));
	const manager = (BigInt(member.permissions) & (MANAGE_CHANNELS | 8n)) !== 0n;
	const known = await accountOf(query, who, false);

	if (event.type === 4) {
		const typed = command?.options?.find((o) => o.focused);
		const search = String(typed?.value ?? '').toLowerCase().trim();
		if (typed?.name === 'timezone') return choices(ZONES.filter((z) => z.toLowerCase().replaceAll('_', ' ').includes(search.replaceAll('_', ' '))).map((z) => ({ name: z, value: z })));
		if (typed?.name === 'group') return choices((await led(known)).filter((g) => g.name.toLowerCase().includes(search)).map((g) => ({ name: g.name, value: g.code })));
		// Evenings first, because that is when people raid.
		const times = Array.from({ length: 48 }, (_, i) => (i + 34) % 48).map((i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
		return choices(times.filter((t) => t.startsWith(search) || t.startsWith(`0${search}`)).map((t) => ({ name: t, value: t })));
	}

	try {
		if (event.type === 3) {
			const group = await groupOf(channel.id);
			if (data.custom_id === 'join') return await joinLink(group, who.subject, known);
			if (data.custom_id !== `reset:${group.code}` || !manager) return say('This button no longer works.');
			await reset(group, known);
			void updateBoards(channel.id).catch((e) => console.error('Discord messages failed:', e.message));
			return { type: 7, data: { content: `**${plain(group.name)}** is empty again.`, components: [] } };
		}
		if (data.name === 'raid-setup') {
			if (!manager) throw new Problem('You need the Manage Channels permission for this.');
			if (command.name === 'close') {
				const group = await groupOf(channel.id);
				await closeBoard(group);
				return { type: 4, data: { content: `Raids of **${plain(group.name)}** are no longer posted here. The group stays on the website.`, allowed_mentions: { parse: [] } } };
			}
			if (command.name === 'reset') {
				const group = await groupOf(channel.id);
				await mustLead(group, known);
				const answer = say(`Remove all players and raids of **${plain(group.name)}**? Its settings, notices and strats stay. This cannot be undone.`);
				return { ...answer, data: { ...answer.data, components: [{ type: 1, components: [{ type: 2, style: 4, label: 'Reset', custom_id: `reset:${group.code}` }] }] } };
			}
			const allowed = BigInt(event.app_permissions ?? '0');
			if ((allowed & 3072n) !== 3072n && (allowed & 8n) === 0n) throw new Problem('I am not allowed to write in this channel. Give me View Channel and Send Messages here, then try again.');
			return await inTurn(`setup:${channel.id}`, async () => {
				const [present] = await query<{ code: string; name: string }>('SELECT g.code, g.name FROM discord_channels d JOIN groups g ON g.id = d.group_id WHERE d.channel_id = $1', [channel.id]);
				if (command.name === 'connect') {
					const group = (await led(known)).find((g) => g.code === options.group);
					if (!group) throw new Problem(`Choose one of the groups you lead from the list. If it is empty, log in with Discord at <${SITE}/account> in the browser where you are the leader.`);
					if (present && present.code !== group.code) throw new Problem(`This channel already has **${plain(present.name)}**. Use \`/raid-setup close\` first.`);
					await connect(group, channel);
				} else if (!present) await create(who, options, channel);
				await query('UPDATE discord_channels SET blocked = false WHERE channel_id = $1', [channel.id]);
				await updateBoards(channel.id, true);
				const [row] = await query<{ message: string | null; blocked: boolean }>('SELECT message_id AS message, blocked FROM discord_channels WHERE channel_id = $1', [channel.id]);
				if (!row?.message || row.blocked) throw new Problem('The group is ready, but I could not write here. Check that I may view this channel and send messages, then use the same command again.');
				const link = `https://discord.com/channels/${event.guild_id}/${event.channel!.id}/${unseal(row.message)}`;
				if (command.name === 'create' && present) return say(`This channel already has **${plain(present.name)}**, so nothing was created and its settings stay. Its message: ${link}\nTo start over use \`/raid-setup reset\`, or \`/raid-setup close\` to make another group here.`);
				return say(`Ready. I keep this message up to date: ${link}\nTo choose reminders and permissions, open the group and log in with Discord.\n${TERMS.replace('joining', 'using this')}`);
			});
		}
		if (command.name === 'join') return await join(who, await groupOf(channel.id), options);
		if (command.name === 'dates') return await dates(await groupOf(channel.id));

		const me = await playerOf(known, await groupOf(channel.id));
		if (command.name === 'jobs') {
			const jobs = ranked(options);
			await query('UPDATE players SET jobs = $1 WHERE id = $2', [jobs, me.id]);
			return say(`Your jobs: ${jobsText(jobs)}.`);
		}
		if (command.name === 'hours') {
			if (options.timezone) {
				me.timezone = zoneFrom(options.timezone);
				await query('UPDATE players SET timezone = $1 WHERE id = $2', [me.timezone, me.id]);
			}
			return say(`**${plain(me.name)}**\nJobs: ${jobsText(me.jobs)}\n${hoursText(me)}`);
		}
		const free = markFree(me.free, DAY_SETS[options.day] ?? [], halfHour(options.from), halfHour(options.to), command.name === 'free');
		await query('UPDATE players SET free = $1 WHERE id = $2', [free, me.id]);
		return say(`You are free every week:\n${hoursText({ ...me, free })}`);
	} catch (e) {
		if (e instanceof Problem) return say(e.message);
		throw e;
	}
}

const ranked = (options: Record<string, string>) => [...new Set(RANKS.map((r) => options[r]).filter((j) => j && isJob(j)))];
type Who = Parameters<typeof accountOf>[1];

async function create(who: Who, options: Record<string, string>, channel: { id: string; name: string }) {
	const timezone = zoneFrom(options.timezone);
	const { name, size, minutes, perWeek } = checked({ ...options, minutes: options.length, perWeekMin: options.raids, perWeekMax: options.raids }, (f) => ({
		name: f.text('name', 'group name', 60),
		size: f.oneOf('size', 'number of players', [4, 8]),
		minutes: f.oneOf('minutes', 'raid length', RAID_MINUTES),
		perWeek: f.perWeek()
	}));
	const key = `create:discord:${who.subject}`;
	if (isBlocked(key, 5) || isBlocked('create', 200)) throw new Problem('Too many new groups. Try again in an hour.');
	countAttempt(key, HOUR);
	countAttempt('create', HOUR);
	const account = (await transaction((query) => accountOf(query, who, true)))!;
	// No password fits: they lead it through their account, and can set passwords on the website.
	const group = await insertGroup(sessionOf(account), { name, size, minutes, perWeek, timezone, joinHash: null, leaderHash: unknownPlayerHash });
	await connect({ ...group, name }, channel);
}

async function join(who: Who, group: Here, options: Record<string, string>) {
	const name = checked({ name: options.character }, (f) => f.text('name', 'character name', 40));
	const jobs = ranked(options);
	const timezone = options.timezone ? zoneFrom(options.timezone) : group.timezone;
	try {
		await transaction(async (query) => {
			await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [group.id]);
			const account = (await accountOf(query, who, true))!;
			const [me] = await query<{ name: string }>('SELECT p.name FROM memberships m JOIN players p ON p.id = m.player_id WHERE m.session_hash = $1 AND m.group_id = $2', [sessionOf(account), group.id]);
			if (me) throw new Problem(`You are already in as ${plain(me.name)}. Change your jobs with \`/raid jobs\` and your times with \`/raid free\`.`);
			const [{ count }] = await query<{ count: number }>('SELECT count(*)::int AS count FROM players WHERE group_id = $1', [group.id]);
			if (count >= maxPlayers(group.size)) throw new Problem('This group is full.');
			const [player] = await query<{ id: string }>(
				`INSERT INTO players (group_id, name, password_hash, timezone, jobs, free) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
				[group.id, name, unknownPlayerHash, timezone, jobs, '0'.repeat(SLOTS)]
			);
			await enterGroup(sessionOf(account), group.id, { playerId: player.id }, query);
		});
	} catch (e) {
		if ((e as { code?: string }).code === '23505') throw new Problem(`Someone in this group already uses that name. If it is you, open <${page(group.code)}> and log in there with Discord.`);
		throw e;
	}
	return say(
		`You are in **${plain(group.name)}** as ${plain(name)}: ${jobsText(jobs)}.\nNow say when you are free, for example \`/raid free day:Tuesday from:19:00 to:23:00\`. Times are in ${timezone}; change that with \`/raid hours\`.\n` +
			`I ping you before your raids. To stop that or to delete your entry, log in with Discord at <${page(group.code)}/me>.\n${TERMS}`
	);
}

async function joinLink(group: Here, user: string, account: string | null) {
	const inside = account && (await query('SELECT 1 FROM memberships WHERE session_hash = $1 AND group_id = $2', [sessionOf(account), group.id])).length;
	if (inside) return say(`You are already in: <${page(group.code)}>`);
	const key = `invite:${group.id}:${user}`;
	if (isBlocked(key, 3)) throw new Problem('You already got three links today. Use one of them, or `/raid join`.');
	const invites = await createInvites(group.id, 1, 1);
	if (!invites) throw new Problem('There are too many unused links right now. Use `/raid join` instead.');
	countAttempt(key, 24 * HOUR);
	return say(`Your own link, which works once and for one day:\n<${page(group.code)}/join#invite=${invites[0]}>\nOr stay here and use \`/raid join\`.`);
}

async function dates(group: Here) {
	const raids = await getRaids(group.id);
	const next = raids
		.flatMap((r) => raidDates({ ...r, timezone: group.timezone }, Date.now(), 3).map((d) => ({ ...d, picks: r.picks })))
		.sort((a, b) => a.instant - b.instant)
		.slice(0, 5);
	if (!next.length) return say(`No raids are confirmed yet. See the suggestions at <${page(group.code)}>.`);
	const lines = next.map((d) => (d.state === 'cancelled' ? `~~${when(d.instant)}~~ cancelled` : `${when(d.instant)}${d.state === 'moved' ? ' (moved)' : ''}`));
	const soon = next.find((d) => d.state !== 'cancelled');
	return say(`**Next raids**\n${lines.join('\n')}${soon ? `\n\n**Lineup on ${when(soon.instant)}**\n${(await lineup(soon.picks, false)).text}` : ''}`);
}
