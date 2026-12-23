import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { purge, readSession } from '#lib/server/groups.ts';

export const init: ServerInit = () => {
	const run = () => purge().catch((e) => console.error('Clean-up failed:', e.message));
	run();
	setInterval(run, 86_400_000).unref();
};

export const handle: Handle = async ({ event, resolve }) => {
	const probe = event.route.id === '/healthz' || event.route.id === '/readyz';
	event.locals.session = probe ? null : await readSession(event);
	const response = await resolve(event);
	if (event.locals.session && !response.headers.has('cache-control')) {
		response.headers.set('cache-control', 'private, no-store');
	}
	return response;
};
