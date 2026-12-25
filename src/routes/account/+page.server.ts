import { error, fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { query, transaction } from '#lib/server/db.ts';
import { canLogIn, providers } from '#lib/server/oauth.ts';
import { safeReturn } from '#lib/server/login.ts';
import { unseal } from '#lib/server/seal.ts';
import { logOut } from '#lib/server/sessions.ts';
import type { Actions, PageServerLoad } from './$types';

const PROBLEMS: Record<string, string> = {
	cancelled: 'The login was cancelled.',
	failed: 'That did not work. Try again.',
	taken: 'That login already belongs to another account. Log out first to use it, or delete the other account to connect it here.',
	different: 'You are logged in there as someone else than the one connected here. Nothing was changed.'
};

export const load = (async ({ locals: { account }, url }) => {
	if (!canLogIn()) error(404, 'Accounts are not available yet.');
	const identities = account ? await query<{ provider: string; name: string | null }>('SELECT provider, name FROM identities WHERE account_id = $1', [account]) : [];
	return {
		signedIn: !!account,
		logins: providers().map((p) => ({ ...p, ...(identities.find((i) => i.provider === p.id) ? { connected: true, user: unseal(identities.find((i) => i.provider === p.id)!.name) } : { connected: false, user: null }) })),
		to: safeReturn(url.searchParams.get('to') ?? '', url.origin),
		problem: PROBLEMS[url.searchParams.get('problem') ?? ''] ?? null
	};
}) satisfies PageServerLoad;

export const actions = {
	logout: async (event) => {
		await logOut(event);
		redirect(303, resolve('/account'));
	},
	disconnect: async ({ locals: { account }, request }) => {
		if (!account) return fail(401, { problem: 'Log in first.' });
		const provider = String((await request.formData()).get('provider'));
		const removed = await transaction(async (query) => {
			await query('SELECT 1 FROM accounts WHERE id = $1 FOR UPDATE', [account]);
			return query('DELETE FROM identities WHERE account_id = $1 AND provider = $2 AND (SELECT count(*) FROM identities WHERE account_id = $1) > 1 RETURNING 1', [account, provider]);
		});
		return removed.length ? { problem: null } : fail(409, { problem: 'This is your only way to log in.' });
	},
	delete: async (event) => {
		const { account } = event.locals;
		await logOut(event);
		if (account) await query('DELETE FROM accounts WHERE id = $1', [account]);
		redirect(303, resolve('/'));
	}
} satisfies Actions;
