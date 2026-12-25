import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { RaidChange } from '#lib/calendar.ts';
import { findConflicts, type GroupSize, type Pick, type Player } from '#lib/planner.ts';
import type { Permission } from '#lib/permissions.ts';
import { query, transaction, type Query } from './db.ts';
import { clearAttempts, countAttempt, isBlocked } from './limits.ts';
import { randomText, verifyPassword } from './passwords.ts';
import { RAID_EXTRAS } from './raid-extras.ts';
import { unseal } from './seal.ts';
import { ensureSession } from './sessions.ts';
import { canLogIn } from './oauth.ts';

export interface Group {
	id: string;
	code: string;
	name: string;
	description: string;
	fflogs_url: string | null;
	size: GroupSize;
	raid_minutes: number;
	raids_per_week_min: number;
	/** The maximum. */
	raids_per_week: number;
	timezone: string;
	active: boolean;
	/** Without one, only invite links let people in. */
	has_password: boolean;
}
export type Can = Record<Permission, boolean>;
export interface Access { group: Group; isLeader: boolean; playerId: string | null; session: string; can: Can }
export interface SavedRaid { id: string; start: number; minutes: number; picks: Pick[]; since: number; changes: RaidChange[] }

const GROUP = 'g.id, g.code, g.name, g.description, g.fflogs_url, g.size, g.raid_minutes, g.raids_per_week_min, g.raids_per_week, g.timezone, g.active, g.join_hash IS NOT NULL AS has_password';
type As = { leader?: boolean; playerId?: string };
export const enterGroup = (session: string, groupId: string, as: As, run: Query = query) =>
	run(
		`INSERT INTO memberships (session_hash, group_id, is_leader, player_id) VALUES ($1, $2, $3, $4)
		 ON CONFLICT (session_hash, group_id) DO UPDATE
		 SET is_leader = memberships.is_leader OR $3, player_id = coalesce($4, memberships.player_id)`,
		[session, groupId, as.leader ?? false, as.playerId ?? null]
	);
export const remember = async (event: RequestEvent, groupId: string, as: As = {}) => enterGroup(await ensureSession(event), groupId, as);

/** Creates a group led by `session`. */
export async function insertGroup(
	session: string,
	g: { name: string; size: number; minutes: number; perWeek: { min: number; max: number }; timezone: string; joinHash: string | null; leaderHash: string }
) {
	const code = randomText(10);
	return transaction(async (query) => {
		const [{ id }] = await query<{ id: string }>(
			`INSERT INTO groups (code, name, size, raid_minutes, raids_per_week_min, raids_per_week, timezone, join_hash, leader_hash)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
			[code, g.name, g.size, g.minutes, g.perWeek.min, g.perWeek.max, g.timezone, g.joinHash, g.leaderHash]
		);
		await enterGroup(session, id, { leader: true }, query);
		return { id, code };
	});
}

export async function findGroup(code: string) {
	const [group] = await query<Group & { join_hash: string | null; leader_hash: string }>(
		`SELECT ${GROUP}, g.join_hash, g.leader_hash FROM groups g WHERE g.code = $1`,
		[code]
	);
	if (!group) error(404, 'This group does not exist. It may have been deleted.');
	return group;
}

export async function isMember(event: RequestEvent, groupId: string) {
	if (!event.locals.session) return false;
	return (await query('SELECT 1 FROM memberships WHERE session_hash = $1 AND group_id = $2', [event.locals.session, groupId])).length > 0;
}

/** Every group page and action starts here. Visitors without access go to the join page. */
export async function requireAccess(event: RequestEvent): Promise<Access> {
	const code = event.params.code!;
	const [row] = event.locals.session
		? await query<Group & { is_leader: boolean; player_id: string | null; permissions: Permission[] | null; stale: boolean }>(
				`SELECT ${GROUP}, m.is_leader, m.player_id, p.permissions, g.last_used_at < now() - interval '1 day' AS stale
				 FROM groups g JOIN memberships m ON m.group_id = g.id
				 LEFT JOIN players p ON p.id = m.player_id
				 WHERE g.code = $1 AND m.session_hash = $2`,
				[code, event.locals.session]
			)
		: [];
	if (!row) {
		await findGroup(code);
		redirect(303, resolve('/g/[code]/join', { code }));
	}
	if (row.stale) await query('UPDATE groups SET last_used_at = now() WHERE id = $1', [row.id]);
	const { is_leader, player_id, permissions, stale: _, ...group } = row;
	const may = (p: Permission) => is_leader || !!permissions?.includes(p);
	const can: Can = { lineup: may('lineup'), calendar: may('calendar'), notices: may('notices'), strats: may('strats') };
	return { group, isLeader: is_leader, playerId: player_id, session: event.locals.session!, can };
}

export async function requireLeader(event: RequestEvent) {
	const access = await requireAccess(event);
	if (!access.isLeader) error(403, 'Only group leaders can do this.');
	return access;
}

/** Read again for every request, so a permission that is taken back stops working at once. */
export async function requirePermission(event: RequestEvent, permission: Permission) {
	const access = await requireAccess(event);
	if (!access.can[permission]) error(403, 'Your leader has not given you permission to do this.');
	return access;
}

/** What the top of every page of a group shows. */
export async function getHead({ group, session, playerId }: Access) {
	const [images, [extra]] = await Promise.all([
		query<{ kind: 'logo' | 'picture'; version: string }>('SELECT kind, version FROM images WHERE group_id = $1', [group.id]),
		query<{ news: number; players: number; zone: string | null }>(
			`SELECT (SELECT count(*)::int FROM notices n WHERE n.group_id = m.group_id AND n.created_at > m.notices_seen_at) AS news,
			        (SELECT count(*)::int FROM players p WHERE p.group_id = m.group_id) AS players,
			        (SELECT timezone FROM players p WHERE p.id = $3) AS zone
			 FROM memberships m WHERE m.group_id = $1 AND m.session_hash = $2`,
			[group.id, session, playerId]
		)
	]);
	return {
		images: Object.fromEntries(images.map((i) => [i.kind, i.version])) as { logo?: string; picture?: string },
		news: extra?.news ?? 0,
		players: extra?.players ?? 0,
		/** The viewer's own zone in this group, if they are a player. */
		zone: extra?.zone ?? null,
		/** Gear is shared through accounts, so without a way to log in there is nothing to show. */
		gear: canLogIn()
	};
}

export async function getPlayers(groupId: string, run: Query = query): Promise<Player[]> {
	return run<Player>(
		`SELECT id, name, timezone, jobs, free, locked_job AS "lockedJob", always_in AS "alwaysIn"
		 FROM players WHERE group_id = $1 ORDER BY created_at, id`,
		[groupId]
	);
}

export const getRaids = (groupId: string) =>
	query<SavedRaid>(
		`SELECT r.id, r.start_minute AS start, r.minutes, r.picks, ${RAID_EXTRAS} FROM raids r WHERE r.group_id = $1 ORDER BY r.start_minute`,
		[groupId]
	);

/** Overlapping raids in this browser's active groups, for the players it is logged in as. */
export async function getConflicts(session: string | null) {
	if (!session) return [];
	const raids = await query<{ group: string; code: string; timezone: string; start: number; minutes: number; since: number; changes: RaidChange[] }>(
		`SELECT g.name AS "group", g.code, g.timezone, r.start_minute AS start, r.minutes, ${RAID_EXTRAS}
		 FROM memberships m JOIN groups g ON g.id = m.group_id JOIN raids r ON r.group_id = g.id
		 WHERE m.session_hash = $1 AND g.active
		   AND r.picks @> jsonb_build_array(jsonb_build_object('playerId', m.player_id::text))`,
		[session]
	);
	return findConflicts(raids.map((r) => ({ ...r, name: r.group, group: r.code })), Date.now()).map(
		({ a, b, instant }) => ({
			instant,
			timezone: a.timezone,
			groups: [a, b].map(({ code, name }) => ({ code, name }))
		})
	);
}

const WINDOW = 15 * 60_000;

export function clientAddress(event: RequestEvent) {
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
}

/**
 * Checks a password against each hash and returns the index that fits, or -1.
 * `blocked` means there were too many wrong guesses, from one address or in total.
 */
export async function tryPassword(event: RequestEvent, target: string, password: string, hashes: string[]) {
	const total = `password:${target}`;
	const own = `${total}:${clientAddress(event)}`;
	if (isBlocked(own, 10) || isBlocked(total, 60)) return { blocked: true, match: -1 };
	// Count first, so that many guesses at the same moment are all counted.
	countAttempt(own, WINDOW);
	countAttempt(total, WINDOW);
	if (password.length <= 200) {
		for (const [i, h] of hashes.entries()) {
			if (await verifyPassword(password, h)) {
				clearAttempts(own);
				return { blocked: false, match: i };
			}
		}
	}
	return { blocked: false, match: -1 };
}
export const TOO_MANY = 'Too many wrong passwords. Wait 15 minutes and try again.';

/** Groups and logins that nobody used for six months, and accounts for two years. An account keeps the groups it leads. */
/** The name of the group's Discord channel, for telling people who can see them there. */
export const getChannel = async (groupId: string) =>
	unseal((await query<{ name: string }>('SELECT channel_name AS name FROM discord_channels WHERE group_id = $1', [groupId]))[0]?.name);

export async function purge() {
	await query("DELETE FROM accounts WHERE last_seen_at < now() - interval '2 years'");
	const groups = await query(
		`DELETE FROM groups g WHERE last_used_at < now() - interval '6 months'
		   AND NOT EXISTS (SELECT 1 FROM memberships m JOIN sessions s ON s.id_hash = m.session_hash WHERE m.group_id = g.id AND m.is_leader AND s.account_id IS NOT NULL)
		 RETURNING id`
	);
	await query("DELETE FROM sessions WHERE last_seen_at < now() - interval '6 months' AND id_hash NOT LIKE 'account:%'");
	await query('DELETE FROM invites WHERE expires_at < now()');
	await query("DELETE FROM reminders WHERE instant < now() - interval '1 day'");
	await query("DELETE FROM raid_changes WHERE week < now() - interval '35 days'");
	if (groups.length) console.log(`Deleted ${groups.length} group(s) unused for six months.`);
}
