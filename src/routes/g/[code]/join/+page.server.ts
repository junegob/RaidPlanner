import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { TOO_MANY, findGroup, remember, tryPassword } from '#lib/server/groups.ts';
import type { Actions, PageServerLoad } from './$types';

export const load = (async ({ params }) => {
	const { name } = await findGroup(params.code);
	return { name };
}) satisfies PageServerLoad;

export const actions = {
	default: async (event) => {
		const group = await findGroup(event.params.code);
		const password = String((await event.request.formData()).get('password') ?? '');
		const { blocked, match } = await tryPassword(event, `group:${group.id}`, password, [group.join_hash, group.leader_hash]);
		if (blocked) return fail(429, { problem: TOO_MANY });
		if (match < 0) return fail(400, { problem: 'That password is not right.' });
		await remember(event, group.id, { leader: match === 1 });
		redirect(303, resolve('/g/[code]', { code: group.code }));
	}
} satisfies Actions;
