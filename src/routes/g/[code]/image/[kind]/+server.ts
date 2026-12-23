import { error } from '@sveltejs/kit';
import { query } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';
import { requireAccess } from '#lib/server/groups.ts';

export const GET: RequestHandler = async (event) => {
	const { group } = await requireAccess(event);
	const [image] = await query<{ data: Buffer }>('SELECT data FROM images WHERE group_id = $1 AND kind = $2', [group.id, event.params.kind]);
	if (!image) error(404, 'There is no image.');
	return new Response(new Uint8Array(image.data), {
		headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=31536000, immutable', 'content-security-policy': "default-src 'none'" }
	});
};
