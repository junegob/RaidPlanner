// Runs the real migrations and then the production build. Uses the Postgres in
// E2E_DATABASE_URL (must be empty), or else starts an in-memory stand-in.
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { verifyKey } from './discord-key.js';

/** @type {import('node:child_process').ChildProcess | undefined} */
let db;
if (process.env.E2E_DATABASE_URL) process.env.DATABASE_URL = process.env.E2E_DATABASE_URL;
else {
	db = spawn('node', ['scripts/dev-db.js', '54331'], { stdio: ['ignore', 'pipe', 'inherit'] });
	await once(/** @type {import('node:stream').Readable} */ (db.stdout), 'data');
	process.env.DATABASE_URL = 'postgres://postgres@127.0.0.1:54331/postgres';
	process.env.DB_POOL_MAX = '1'; // the stand-in mixes up simultaneous connections
}
if (spawnSync('node', ['scripts/migrate.js'], { stdio: 'inherit' }).status) process.exit(1);

// Stands in for Discord and Google. The cookie `person` says who is sitting at the browser.
// With `_new` at the end it is the same person with another name and picture.
/** @type {Map<string, { person: string, challenge: string, redirect: string }>} */
const codes = new Map();
const PICTURE = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#b391e6' } }).png().toBuffer();
/** What the bot posted. @type {{ channel: string, id: string, content: string, allowed_mentions: object }[]} */
const posts = [];
let made = 0;
const oauth = createServer(async (request, response) => {
	const url = new URL(request.url ?? '', 'http://localhost:4198');
	const [, provider, step] = url.pathname.split('/');
	const answer = (/** @type {number} */ status, /** @type {object} */ body) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
	if (provider === 'posts' && request.method === 'DELETE') return answer(200, posts.splice(posts.findIndex((p) => p.id === step), 1));
	if (provider === 'posts') return answer(200, posts.filter((p) => p.channel === step));
	if (provider === 'api') {
		if (request.headers.authorization !== 'Bot bot-token') return answer(401, {});
		if (step === 'applications') return answer(200, { id: '1', verify_key: verifyKey, interactions_endpoint_url: null });
		const channel = url.pathname.split('/')[3];
		if (channel.startsWith('blocked')) return answer(403, { code: 50013 });
		let body = '';
		for await (const part of request) body += part;
		const id = url.pathname.split('/')[5];
		const old = posts.find((p) => p.id === id);
		if (id && !old) return answer(404, { code: 10008 });
		if (old) Object.assign(old, JSON.parse(body));
		else posts.push({ channel, id: String(++made), ...JSON.parse(body) });
		return answer(200, { id: id ?? String(made) });
	}
	if (step === 'authorize') {
		const get = (/** @type {string} */ name) => url.searchParams.get(name) ?? '';
		const person = /person=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1];
		const back = new URL(get('redirect_uri'));
		back.searchParams.set('state', get('state'));
		if (person) {
			const code = String(codes.size + 1);
			codes.set(code, { person, challenge: get('code_challenge'), redirect: get('redirect_uri') });
			back.searchParams.set('code', code);
		} else back.searchParams.set('error', 'access_denied');
		return response.writeHead(302, { location: back.href }).end();
	}
	if (step === 'token') {
		let body = '';
		for await (const part of request) body += part;
		const form = new URLSearchParams(body);
		const known = codes.get(form.get('code') ?? '');
		const proof = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
		if (!known || known.challenge !== proof || known.redirect !== form.get('redirect_uri') || form.get('client_secret') !== `${provider}-secret`) return answer(400, {});
		return answer(200, { access_token: known.person });
	}
	if (step === 'avatars') return url.pathname.includes('/gone-') ? answer(404, {}) : response.writeHead(200, { 'content-type': 'image/png' }).end(PICTURE);
	const person = request.headers.authorization?.replace('Bearer ', '');
	answer(200, provider === 'discord' ? { id: person?.replace('_new', ''), username: person, avatar: (person?.endsWith('_new') ? 'b' : 'a').repeat(32) } : { sub: person });
}).listen(4198);
const app = spawn('node', ['build'], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM', 'exit']) process.on(signal, () => { app.kill(); db?.kill(); oauth.close(); if (signal !== 'exit') process.exit(); });
app.on('exit', () => process.exit());
