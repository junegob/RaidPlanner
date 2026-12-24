import { error, redirect } from '@sveltejs/kit';
import { isProvider, startLogin } from '#lib/server/oauth.ts';
import { LOGIN_COOKIE, callbackUrl } from '#lib/server/login.ts';
import { cookieOptions } from '#lib/server/sessions.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = (event) => {
	const { provider } = event.params;
	if (!isProvider(provider)) error(404, 'You cannot log in this way.');
	const { url, state, verifier } = startLogin(provider, callbackUrl(event, provider));
	const to = event.url.searchParams.get('to') ?? '';
	event.cookies.set(LOGIN_COOKIE, JSON.stringify({ provider, state, verifier, to: to.length <= 200 ? to : '' }), cookieOptions(event, 600));
	event.setHeaders({ 'cache-control': 'no-store' });
	redirect(302, url, { external: true }); // one of the sites in oauth.ts
};
