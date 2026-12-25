import { createHash, randomBytes } from 'node:crypto';
import { avatarName } from './avatars.ts';
import { canSeal, seal, sealIf } from './seal.ts';
import type { Identity } from './sessions.ts';

// The browser tests put a stand-in for both sites here.
const TEST = process.env.TEST_ONLY_OAUTH_URL;

type Provider = Identity['provider'];
interface Site {
	name: string;
	authorize: string;
	token: string;
	user: string;
	scope: string;
	read: (user: Record<string, unknown>) => { subject: unknown; name: string | null; avatar: string | null };
}
/** Asks for as little as possible: no email address from either, and no name or picture from Google. */
const SITES: Record<Provider, Site> = {
	discord: {
		name: 'Discord',
		authorize: 'https://discord.com/oauth2/authorize',
		token: 'https://discord.com/api/oauth2/token',
		user: 'https://discord.com/api/users/@me',
		scope: 'identify',
		read: (u) => ({ subject: u.id, name: typeof u.username === 'string' ? u.username.slice(0, 80) : null, avatar: avatarName(u.avatar) })
	},
	google: {
		name: 'Google',
		authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
		token: 'https://oauth2.googleapis.com/token',
		user: 'https://openidconnect.googleapis.com/v1/userinfo',
		scope: 'openid',
		read: (u) => ({ subject: u.sub, name: null, avatar: null })
	}
};
if (TEST) for (const [id, site] of Object.entries(SITES)) Object.assign(site, { authorize: `${TEST}/${id}/authorize`, token: `${TEST}/${id}/token`, user: `${TEST}/${id}/user` });

const keys = (provider: Provider) => {
	const id = process.env[`${provider.toUpperCase()}_CLIENT_ID`];
	const secret = process.env[`${provider.toUpperCase()}_CLIENT_SECRET`];
	return id && secret ? { id, secret } : null;
};
/** Only the sites the server has keys for. */
export const providers = () => (Object.keys(SITES) as Provider[]).filter((p) => canSeal && keys(p)).map((id) => ({ id, name: SITES[id].name }));
export const canLogIn = () => providers().length > 0;
export const isProvider = (id: string): id is Provider => providers().some((p) => p.id === id);

const random = () => randomBytes(32).toString('base64url');

/** Where to send the browser, and what to remember until it comes back. */
export function startLogin(provider: Provider, redirectUri: string) {
	const state = random();
	const verifier = random();
	const url = new URL(SITES[provider].authorize);
	url.search = new URLSearchParams({
		response_type: 'code',
		client_id: keys(provider)!.id,
		redirect_uri: redirectUri,
		scope: SITES[provider].scope,
		state,
		code_challenge: createHash('sha256').update(verifier).digest('base64url'),
		code_challenge_method: 'S256'
	}).toString();
	return { url: url.href, state, verifier };
}

/** Asks the site who came back. The keys it hands out are used once and forgotten. */
export async function finishLogin(provider: Provider, redirectUri: string, code: string, verifier: string): Promise<Identity> {
	const { id, secret } = keys(provider)!;
	const site = SITES[provider];
	const ask = async (url: string, init: RequestInit) => {
		const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(10_000) });
		if (!response.ok) throw new Error(`${site.name} answered with ${response.status}`);
		return (await response.json()) as Record<string, unknown>;
	};
	const { access_token } = await ask(site.token, {
		method: 'POST',
		body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: id, client_secret: secret, code_verifier: verifier })
	});
	const { subject, name, avatar } = site.read(await ask(site.user, { headers: { authorization: `Bearer ${access_token}` } }));
	if (typeof subject !== 'string' || !subject || subject.length > 255) throw new Error(`${site.name} did not say who logged in`);
	return { provider, subject: seal(subject), name: sealIf(name), avatar: sealIf(avatar) };
}
