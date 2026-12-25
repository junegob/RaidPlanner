import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { startBot } from '#lib/server/discord/api.ts';
import { updateBoards } from '#lib/server/discord/board.ts';
import { COMMANDS } from '#lib/server/discord/commands.ts';
import { startReminders } from '#lib/server/discord/posts.ts';
import { purge } from '#lib/server/groups.ts';
import { startSealing } from '#lib/server/seal.ts';
import { readSession } from '#lib/server/sessions.ts';

export const init: ServerInit = async () => {
	await startSealing();
	const run = () => purge().catch((e) => console.error('Clean-up failed:', e.message));
	run();
	setInterval(run, 86_400_000).unref();
	void startBot(COMMANDS);
	startReminders(() => updateBoards(), process.env.TEST_ONLY_OAUTH_URL ? 1000 : undefined);
};

export const handle: Handle = async ({ event, resolve }) => {
	const probe = event.route.id === '/healthz' || event.route.id === '/readyz';
	Object.assign(event.locals, probe ? { session: null, account: null } : await readSession(event));
	const response = await resolve(event);
	if (event.locals.session && !response.headers.has('cache-control')) {
		response.headers.set('cache-control', 'private, no-store');
	}
	return response;
};
