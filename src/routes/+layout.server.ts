import { query } from '#lib/server/db.ts';
import { getProfile } from '#lib/server/avatars.ts';
import { canLogIn } from '#lib/server/oauth.ts';
import type { LayoutServerLoad } from './$types';

/** The groups in the side menu and on the start page. */
export const load = (async ({ locals }) => {
	const profile = await getProfile(locals.account);
	const account = { available: canLogIn(), signedIn: !!locals.account, avatar: profile?.avatar ?? null, name: profile?.name ?? null };
	if (!locals.session) return { groups: [], account };
	const groups = await query<{ code: string; name: string; size: number; active: boolean; is_leader: boolean; player: string | null; logo: string | null; raids: number; players: number }>(
		`SELECT g.code, g.name, g.size, g.active, m.is_leader, p.name AS player, i.version AS logo,
		        (SELECT count(*)::int FROM raids r WHERE r.group_id = g.id) AS raids,
		        (SELECT count(*)::int FROM players q WHERE q.group_id = g.id) AS players
		 FROM memberships m JOIN groups g ON g.id = m.group_id
		 LEFT JOIN players p ON p.id = m.player_id
		 LEFT JOIN images i ON i.group_id = g.id AND i.kind = 'logo'
		 WHERE m.session_hash = $1 ORDER BY lower(g.name)`,
		[locals.session]
	);
	return { groups, account };
}) satisfies LayoutServerLoad;
