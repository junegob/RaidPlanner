import { createHash, randomBytes } from 'node:crypto';
import type { RequestEvent } from '@sveltejs/kit';
import { query, transaction, type Query } from './db.ts';

const COOKIE = 'raid_planner_session';
const HALF_YEAR = 180 * 86_400;
const DAY = 86_400_000;
export const COOKIE_PATH = '/raid-tools/raid-planner'; // the same as `paths.base` in vite.config.ts

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
/** The session that holds the groups of an account. See migrations/005_accounts.sql. */
export const sessionOf = (account: string) => `account:${account}`;

export const cookieOptions = (event: RequestEvent, maxAge = HALF_YEAR) => ({
	path: COOKIE_PATH,
	httpOnly: true,
	secure: event.url.protocol === 'https:',
	sameSite: 'lax' as const,
	maxAge
});

/** Reads the login cookie. Called once per request, from the server hook. */
export async function readSession(event: RequestEvent): Promise<App.Locals> {
	const token = event.cookies.get(COOKIE);
	const nobody = { session: null, account: null };
	if (!token) return nobody;
	const id = hash(token);
	const [session] = await query<{ last_seen_at: Date; account_id: string | null }>('SELECT last_seen_at, account_id FROM sessions WHERE id_hash = $1', [id]);
	if (!session) return nobody;
	const account = session.account_id;
	if (Date.now() - session.last_seen_at.getTime() > DAY) {
		await query('UPDATE sessions SET last_seen_at = now() WHERE id_hash = $1', [id]);
		if (account) await query('UPDATE accounts SET last_seen_at = now() WHERE id = $1', [account]);
		event.cookies.set(COOKIE, token, cookieOptions(event));
	}
	return { session: account ? sessionOf(account) : id, account };
}

/** The cookie is only created when someone enters or creates a group, or logs in. */
export async function ensureSession(event: RequestEvent): Promise<string> {
	if (event.locals.session) return event.locals.session;
	const token = randomBytes(32).toString('base64url');
	const id = hash(token);
	await query('INSERT INTO sessions (id_hash) VALUES ($1)', [id]);
	event.cookies.set(COOKIE, token, cookieOptions(event));
	event.locals.session = id;
	return id;
}

/** Everything but the provider is encrypted, see seal.ts. */
export interface Identity { provider: 'discord' | 'google'; subject: string; name: string | null; avatar: string | null }

/** The account of someone at Discord or Google. With `create` they get one if they have none. Their name and picture are brought up to date. */
export async function accountOf(query: Query, { provider, subject, name, avatar }: Identity, create: boolean): Promise<string | null> {
	// Two requests of the same person at the same moment wait for each other.
	if (create) await query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${provider}:${subject}`]);
	const [known] = await query<{ account_id: string }>('SELECT account_id FROM identities WHERE provider = $1 AND subject = $2', [provider, subject]);
	if (known) {
		await query('UPDATE identities SET name = $3, avatar = $4 WHERE provider = $1 AND subject = $2 AND (name, avatar) IS DISTINCT FROM ($3::text, $4::text)', [provider, subject, name, avatar]);
		await query("UPDATE accounts SET last_seen_at = now() WHERE id = $1 AND last_seen_at < now() - interval '1 day'", [known.account_id]);
		return known.account_id;
	}
	if (!create) return null;
	const [{ id }] = await query<{ id: string }>('INSERT INTO accounts DEFAULT VALUES RETURNING id');
	await query('INSERT INTO sessions (id_hash, account_id) VALUES ($1, $2)', [sessionOf(id), id]);
	await query('INSERT INTO identities (provider, subject, account_id, name, avatar) VALUES ($1, $2, $3, $4, $5)', [provider, subject, id, name, avatar]);
	return id;
}

/**
 * Logs this browser in, and makes the account if there is none yet. The groups this browser was in
 * move to the account. Someone who is logged in already connects a second way to log in instead:
 * it can be `taken` by another account, or `different` from the one of that site that is connected.
 * Logging in again at the same site brings the name and picture up to date.
 */
export async function logIn(event: RequestEvent, who: Identity): Promise<'done' | 'taken' | 'different'> {
	const current = event.locals.account;
	const token = randomBytes(32).toString('base64url');
	const result = await transaction(async (query) => {
		const found = await accountOf(query, who, !current);
		if (current) {
			if (found) return found === current ? 'done' : 'taken';
			const added = await query(
				'INSERT INTO identities (provider, subject, account_id, name, avatar) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING 1',
				[who.provider, who.subject, current, who.name, who.avatar]
			);
			return added.length ? 'done' : 'different';
		}
		const account = found!;
		const browser = event.locals.session;
		if (browser) {
			await query(
				`INSERT INTO memberships (session_hash, group_id, is_leader, player_id, notices_seen_at)
				 SELECT $2, group_id, is_leader, player_id, notices_seen_at FROM memberships WHERE session_hash = $1
				 ON CONFLICT (session_hash, group_id) DO UPDATE
				 SET is_leader = memberships.is_leader OR excluded.is_leader, player_id = coalesce(memberships.player_id, excluded.player_id)`,
				[browser, sessionOf(account)]
			);
			await query('DELETE FROM sessions WHERE id_hash = $1', [browser]);
		}
		await query('UPDATE accounts SET last_seen_at = now() WHERE id = $1', [account]);
		await query('INSERT INTO sessions (id_hash, account_id) VALUES ($1, $2)', [hash(token), account]);
		return 'done';
	});
	if (result === 'done' && !current) event.cookies.set(COOKIE, token, cookieOptions(event));
	return result;
}

export async function logOut(event: RequestEvent) {
	const token = event.cookies.get(COOKIE);
	if (token) await query('DELETE FROM sessions WHERE id_hash = $1', [hash(token)]);
	event.cookies.delete(COOKIE, { path: COOKIE_PATH });
}
