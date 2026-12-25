import { json } from '@sveltejs/kit';
import { isFromDiscord } from '#lib/server/discord/api.ts';
import { answer, type Interaction } from '#lib/server/discord/commands.ts';
import type { RequestHandler } from './$types';

/** Discord sends every command and button here, signed. */
export const POST: RequestHandler = async ({ request }) => {
	const body = await request.text();
	if (!isFromDiscord(request.headers.get('x-signature-ed25519'), request.headers.get('x-signature-timestamp'), body)) return new Response('Not signed by Discord.', { status: 401 });
	const event: Interaction = JSON.parse(body);
	if (event.type === 1) return json({ type: 1 });
	try {
		return json(await answer(event));
	} catch (e) {
		console.error('Discord command failed:', (e as Error).message);
		return json({ type: 4, data: { content: 'That did not work. Try again in a moment.', flags: 64 } });
	}
};
