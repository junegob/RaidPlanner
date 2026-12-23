import { getConflicts } from '#lib/server/groups.ts';
import type { PageServerLoad } from './$types';

export const load = (async ({ locals }) => ({ conflicts: await getConflicts(locals.session) })) satisfies PageServerLoad;
