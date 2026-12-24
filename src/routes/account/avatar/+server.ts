import { error } from '@sveltejs/kit';
import { fetchAvatar, getProfile } from '#lib/server/avatars.ts';
import type { RequestHandler } from './$types';

/** The picture of whoever asks. Nobody else's can be seen. */
export const GET: RequestHandler = async ({ locals }) => {
	const profile = await getProfile(locals.account);
	const picture = profile?.avatar ? await fetchAvatar(profile.subject, profile.avatar).catch(() => null) : null;
	if (!picture) error(404, 'There is no picture.');
	// The address contains the name of the picture, so a new one is loaded at once.
	return new Response(picture.bytes, { headers: { 'content-type': picture.type, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' } });
};
