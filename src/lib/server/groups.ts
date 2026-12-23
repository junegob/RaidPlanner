import { createHash, randomBytes } from 'node:crypto';
import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { findConflicts, type GroupSize, type Pick, type Player } from '#lib/planner.ts';
import { query, type Query } from './db.ts';
import { clearAttempts, countAttempt, isBlocked } from './limits.ts';
import { verifyPassword } from './passwords.ts';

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
export interface Access { group: Group; isLeader: boolean; playerId: string | null; session: string }
export interface SavedRaid { id: string; start: number; minutes: number; picks: Pick[] }

const GROUP = 'g.id, g.code, g.name, g.description, g.fflogs_url, g.size, g.raid_minutes, g.raids_per_week_min, g.raids_per_week, g.timezone, g.active, g.join_hash IS NOT NULL AS has_password';
const COOKIE = 'raid_planner_session';
const HALF_YEAR = 180 * 86_400;
const DAY = 86_400_000;

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const cookieOptions = (event: RequestEvent) => ({
	path: '/raid-planner', // the same as `paths.base` in vite.config.ts
	httpOnly: true,
	secure: event.url.protocol === 'https:',
	sameSite: 'lax' as const,
	maxAge: HALF_YEAR
});

/** Reads the login cookie. Called once per request, from the server hook. */
export async function readSession(event: RequestEvent): Promise<string | null> {
	const token = event.cookies.get(COOKIE);
	if (!token) return null;
	const id = hash(token);
	const [session] = await query<{ last_seen_at: Date }>('SELECT last_seen_at FROM sessions WHERE id_hash = $1', [id]);
	if (!session) return null;
	if (Date.now() - session.last_seen_at.getTime() > DAY) {
		await query('UPDATE sessions SET last_seen_at = now() WHERE id_hash = $1', [id]);
		event.cookies.set(COOKIE, token, cookieOptions(event));
	}
	return id;
}

/** The cookie is only created when someone enters or creates a group. */
async function ensureSession(event: RequestEvent): Promise<string> {
	if (event.locals.session) return event.locals.session;
	const token = randomBytes(32).toString('base64url');
	const id = hash(token);
	await query('INSERT INTO sessions (id_hash) VALUES ($1)', [id]);
	event.cookies.set(COOKIE, token, cookieOptions(event));
	event.locals.session = id;
	return id;
}

export async function remember(event: RequestEvent, groupId: string, as: { leader?: boolean; playerId?: string } = {}) {
	const session = await ensureSession(event);
	await query(
		`INSERT INTO memberships (session_hash, group_id, is_leader, player_id) VALUES ($1, $2, $3, $4)
		 ON CONFLICT (session_hash, group_id) DO UPDATE
		 SET is_leader = memberships.is_leader OR $3, player_id = coalesce($4, memberships.player_id)`,
		[session, groupId, as.leader ?? false, as.playerId ?? null]
	);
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
		? await query<Group & { is_leader: boolean; player_id: string | null; stale: boolean }>(
				`SELECT ${GROUP}, m.is_leader, m.player_id, g.last_used_at < now() - interval '1 day' AS stale
				 FROM groups g JOIN memberships m ON m.group_id = g.id
				 WHERE g.code = $1 AND m.session_hash = $2`,
				[code, event.locals.session]
			)
		: [];
	if (!row) {
		await findGroup(code);
		redirect(303, resolve('/g/[code]/join', { code }));
	}
	if (row.stale) await query('UPDATE groups SET last_used_at = now() WHERE id = $1', [row.id]);
	const { is_leader, player_id, stale: _, ...group } = row;
	return { group, isLeader: is_leader, playerId: player_id, session: event.locals.session! };
}

export async function requireLeader(event: RequestEvent) {
	const access = await requireAccess(event);
	if (!access.isLeader) error(403, 'Only group leaders can do this.');
	return access;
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
		'SELECT id, start_minute AS start, minutes, picks FROM raids WHERE group_id = $1 ORDER BY start_minute',
		[groupId]
	);

/** Overlapping raids in this browser's active groups, for the players it is logged in as. */
export async function getConflicts(session: string | null) {
	if (!session) return [];
	const raids = await query<{ group: string; code: string; timezone: string; start: number; minutes: number }>(
		`SELECT g.name AS "group", g.code, g.timezone, r.start_minute AS start, r.minutes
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

/** Anonymous groups and logins that nobody used for six months. */
export async function purge() {
	const groups = await query("DELETE FROM groups WHERE last_used_at < now() - interval '6 months' RETURNING id");
	await query("DELETE FROM sessions WHERE last_seen_at < now() - interval '6 months'");
	await query('DELETE FROM invites WHERE expires_at < now()');
	if (groups.length) console.log(`Deleted ${groups.length} group(s) unused for six months.`);
}
