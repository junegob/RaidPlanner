import { createPublicKey, verify, type KeyObject } from 'node:crypto';
import { canSeal, unseal } from '../seal.ts';
import { COOKIE_PATH } from '../sessions.ts';

// The browser tests put a stand-in for Discord here, see tests/e2e/server.js.
const TEST = process.env.TEST_ONLY_OAUTH_URL;
const API = TEST ? `${TEST}/api` : 'https://discord.com/api/v10';
const TOKEN = process.env.DISCORD_BOT_TOKEN;
const ORIGIN = process.env.ORIGIN ?? '';
/** Our own address, for links in messages. */
export const SITE = ORIGIN + COOKIE_PATH;
export const page = (code: string) => `${SITE}/g/${code}`;

/** Goes with everything that makes an account. */
export const TERMS = `By joining you agree to the [terms of use](<${ORIGIN}/terms.html>). See also the [privacy notice](<${ORIGIN}/privacy.html#discord-bot>).`;

export class DiscordError extends Error {
	constructor(public status: number, public code: number | null) {
		super(`Discord answered with ${status}${code ? `, code ${code}` : ''}`);
	}
}

/** The messages of a channel, or one of them. Both come encrypted from the database. */
export const messages = (channel: string, message?: string) => `/channels/${unseal(channel)}/messages${message ? `/${unseal(message)}` : ''}`;

export async function discord<T>(method: string, path: string, body?: object, tries = 3): Promise<T> {
	const response = await fetch(API + path, {
		method,
		headers: { authorization: `Bot ${TOKEN}`, 'user-agent': `DiscordBot (${SITE}, 1)`, ...(body ? { 'content-type': 'application/json' } : {}) },
		body: body && JSON.stringify(body),
		redirect: 'error',
		signal: AbortSignal.timeout(10_000)
	});
	const answer = (await response.json().catch(() => null)) as { retry_after?: number; code?: number } | null;
	if (response.status === 429 && tries > 1 && (answer?.retry_after ?? 99) < 30) {
		await new Promise((go) => setTimeout(go, answer!.retry_after! * 1000 + 100));
		return discord(method, path, body, tries - 1);
	}
	if (!response.ok) throw new DiscordError(response.status, answer?.code ?? null);
	return answer as T;
}

let app: { id: string; key: KeyObject } | null = null;
/** False until Discord has told us who we are, or when there is no bot. */
export const botReady = () => !!app;

/** View Channel and Send Messages: all the bot needs. */
export const addBotUrl = () => app && `https://discord.com/oauth2/authorize?client_id=${app.id}&scope=bot%20applications.commands&permissions=3072`;

/** Tells Discord our commands and where to send them. Needs nothing but the token. */
export async function startBot(commands: object[]) {
	if (!TOKEN || !canSeal) return;
	const again = (work: () => Promise<void>, seconds: number, tries: number) =>
		work().catch((e) => {
			console.error('Discord bot:', e.message);
			if (tries > 1) setTimeout(() => again(work, seconds, tries - 1), seconds * 1000).unref();
		});
	const address = `${SITE}/discord`;
	await again(async () => {
		const me = await discord<{ id: string; verify_key: string; interactions_endpoint_url: string | null }>('GET', '/applications/@me');
		app = { id: me.id, key: createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(me.verify_key, 'hex').toString('base64url') } }) };
		await discord('PUT', `/applications/${me.id}/commands`, commands);
		console.log('Discord bot: ready');
		if (me.interactions_endpoint_url === address || !address.startsWith('https:')) return;
		// Discord tries the address before it accepts it, so this has to wait until visitors reach this copy of the app.
		const tell = () => again(async () => void (await discord('PATCH', '/applications/@me', { interactions_endpoint_url: address }), console.log('Discord bot: address set')), 30, 10);
		setTimeout(tell, 20_000).unref();
	}, 60, Infinity);
}

/** Whether Discord sent this, just now. */
export function isFromDiscord(signature: string | null, timestamp: string | null, body: string) {
	if (!app || !timestamp || !/^[0-9a-f]{128}$/i.test(signature ?? '') || !(Math.abs(Date.now() / 1000 - Number(timestamp)) < 300)) return false;
	return verify(null, Buffer.from(timestamp + body), app.key, Buffer.from(signature!, 'hex'));
}
