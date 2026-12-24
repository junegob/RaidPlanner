import { json, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { moveSession } from '#lib/server/groups.ts';
import type { RequestHandler } from './$types';

// Otherwise SvelteKit would redirect to the new address before the login has moved.
export const trailingSlash = 'ignore';

/**
 * The app used to be at /raid-planner. The proxy sends that address here, because the old login
 * cookie only comes along with requests to it. /raid-planner/session is asked by the layout, for
 * people who go straight to the new address. Can go in July 2027, when no old cookie is left.
 */
export const GET: RequestHandler = (event) => {
	const moved = moveSession(event);
	event.setHeaders({ 'cache-control': 'no-store' });
	if (event.params.rest === 'session') return json({ moved });
	// `resolve` can be relative, and the browser still shows the old address.
	const base = new URL(resolve('/'), event.url).pathname;
	redirect(302, base + event.params.rest.split('/').map(encodeURIComponent).join('/') + event.url.search);
};
