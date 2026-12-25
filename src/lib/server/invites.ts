import { createHash, randomBytes } from 'node:crypto';
import { transaction, query } from './db.ts';

export const INVITE_DAYS = 7;
const MAX_OPEN = 50;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/** Returns the new tokens, which are only stored as hashes, or null when too many are still unused. */
export async function createInvites(groupId: string, count: number, days = INVITE_DAYS) {
	const tokens = Array.from({ length: count }, () => randomBytes(16).toString('base64url'));
	return transaction(async (query) => {
		await query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [groupId]);
		const [{ open }] = await query<{ open: number }>('SELECT count(*)::int AS open FROM invites WHERE group_id = $1 AND expires_at > now()', [groupId]);
		if (open + count > MAX_OPEN) return null;
		await query(
			`INSERT INTO invites (token_hash, group_id, expires_at) SELECT unnest($1::text[]), $2, now() + make_interval(days => $3)`,
			[tokens.map(hash), groupId, days]
		);
		return tokens;
	});
}

/** Deleting the row is what makes it single use, also when two people open the link at once. */
export async function spendInvite(groupId: string, token: string) {
	const used = await query('DELETE FROM invites WHERE token_hash = $1 AND group_id = $2 AND expires_at > now() RETURNING token_hash', [hash(token), groupId]);
	return used.length === 1;
}
