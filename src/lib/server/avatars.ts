import { query } from './db.ts';
import { seal, unseal } from './seal.ts';

// The browser tests put a stand-in for Discord here, see oauth.ts.
const CDN = process.env.TEST_ONLY_OAUTH_URL ? `${process.env.TEST_ONLY_OAUTH_URL}/discord` : 'https://cdn.discordapp.com';
const MAX_BYTES = 300_000;
const KEEP = 200;
const HOUR = 3_600_000;

/** What Discord says about the picture, if it looks like it should. */
export const avatarName = (value: unknown) => (typeof value === 'string' && /^(a_)?[0-9a-f]{32}$/.test(value) ? value : null);

/** Who an account is at Discord, if connected. `avatar` is the name of the picture, which changes when the picture does. */
export async function getProfile(account: string | null) {
	if (!account) return null;
	const [row] = await query<{ subject: string; name: string | null; avatar: string | null }>("SELECT subject, name, avatar FROM identities WHERE account_id = $1 AND provider = 'discord'", [account]);
	const subject = unseal(row?.subject);
	return subject ? { subject, name: unseal(row.name), avatar: unseal(row.avatar) } : null;
}

// Pictures only pass through: they are kept in memory for an hour at most.
const pictures = new Map<string, { until: number; type: string; bytes: Uint8Array<ArrayBuffer> }>();

/** Fetches the picture for the browser, so that Discord does not see who looks at it. */
export async function fetchAvatar(subject: string, avatar: string) {
	const key = `${subject}/${avatar}`;
	const kept = pictures.get(key);
	if (kept && kept.until > Date.now()) return kept;
	pictures.delete(key);
	const response = await fetch(`${CDN}/avatars/${encodeURIComponent(subject)}/${avatar}.png?size=128`, { redirect: 'error', signal: AbortSignal.timeout(5000) });
	if (response.status === 404) {
		// They have another picture by now. We learn which one at their next login.
		await query("UPDATE identities SET avatar = NULL WHERE provider = 'discord' AND subject = $1 AND avatar = $2", [seal(subject), seal(avatar)]);
		return null;
	}
	const type = response.headers.get('content-type') ?? '';
	if (!response.ok || !/^image\/(png|webp|jpeg|gif)$/.test(type) || Number(response.headers.get('content-length')) > MAX_BYTES) return null;
	const bytes = new Uint8Array(await response.arrayBuffer());
	if (bytes.length > MAX_BYTES) return null;
	const picture = { until: Date.now() + HOUR, type, bytes };
	if (pictures.size >= KEEP) pictures.delete(pictures.keys().next().value!);
	pictures.set(key, picture);
	setTimeout(() => pictures.get(key) === picture && pictures.delete(key), HOUR).unref();
	return picture;
}
