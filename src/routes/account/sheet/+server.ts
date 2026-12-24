import { json } from '@sveltejs/kit';
import { getProfile } from '#lib/server/avatars.ts';
import { query } from '#lib/server/db.ts';
import { isSheet } from '#lib/server/gear.ts';
import { canLogIn } from '#lib/server/oauth.ts';
import type { RequestHandler } from './$types';

// Greed Sheet, on the same site, saves here for people with an account.
const MAX = 400_000;
interface Saved { version: number; sheet: unknown }

const headers = { 'cache-control': 'private, no-store' };
const saved = async (account: string): Promise<Saved> =>
	(await query<Saved>('SELECT version, data AS sheet FROM sheets WHERE account_id = $1', [account]))[0] ?? { version: 0, sheet: null };

export const GET: RequestHandler = async ({ locals: { account } }) =>
	json({ available: canLogIn(), account, ...(account ? { avatar: (await getProfile(account))?.avatar ?? null, ...(await saved(account)) } : {}) }, { headers });

/** `version` is the one the change is based on. If there is a newer one by now, that one comes back with a 409. */
export const PUT: RequestHandler = async ({ locals: { account }, request }) => {
	const answer = (status: number, body: object) => json(body, { status, headers });
	// Another site cannot send this type without asking first, and is refused then.
	if (request.headers.get('content-type') !== 'application/json') return answer(415, {});
	if (!account) return answer(401, {});
	if (Number(request.headers.get('content-length') ?? Infinity) > MAX) return answer(413, {});
	const text = await request.text();
	if (text.length > MAX) return answer(413, {});
	let body: Partial<Saved> | null;
	try {
		body = JSON.parse(text);
	} catch {
		return answer(400, {});
	}
	if (!body || !Number.isInteger(body.version) || !isSheet(body.sheet)) return answer(400, {});
	const [row] = body.version
		? await query<{ version: number }>('UPDATE sheets SET data = $2, version = version + 1, updated_at = now() WHERE account_id = $1 AND version = $3 RETURNING version', [account, JSON.stringify(body.sheet), body.version])
		: await query<{ version: number }>('INSERT INTO sheets (account_id, data) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING version', [account, JSON.stringify(body.sheet)]);
	return row ? answer(200, { account, version: row.version }) : answer(409, { account, ...(await saved(account)) });
};
