import { fail } from '@sveltejs/kit';
import { query } from '#lib/server/db.ts';
import { Form } from '#lib/server/validate.ts';
import type { Actions, PageServerLoad } from './$types';

export const load = (async ({ locals }) => {
	const entries = locals.session
		? await query<{ code: string; name: string; player: string; jobs: string[] }>(
				`SELECT g.code, g.name, p.name AS player, p.jobs FROM memberships m
				 JOIN players p ON p.id = m.player_id JOIN groups g ON g.id = m.group_id
				 WHERE m.session_hash = $1 ORDER BY lower(g.name)`,
				[locals.session]
			)
		: [];
	return { entries };
}) satisfies PageServerLoad;

export const actions = {
	default: async ({ request, locals }) => {
		const data = await request.formData();
		const form = new Form(data);
		const jobs = form.jobs();
		if (form.problem) return fail(400, { problem: form.problem });
		const updated = await query(
			`UPDATE players p SET jobs = $1 FROM memberships m JOIN groups g ON g.id = m.group_id
			 WHERE m.player_id = p.id AND m.session_hash = $2 AND g.code = ANY($3) RETURNING p.id`,
			[jobs, locals.session, data.getAll('group').map(String)]
		);
		return { done: updated.length === 1 ? 'Updated 1 group.' : `Updated ${updated.length} groups.` };
	}
} satisfies Actions;
