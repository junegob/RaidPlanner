import { query } from '#lib/server/db.ts';
import { allSealed } from '#lib/server/seal.ts';

export async function GET() {
	try {
		// Name the newest table or column, so that this version only gets visitors once its migration ran.
		await query('SELECT ping FROM players LIMIT 1');
		if (!allSealed()) throw new Error('still encrypting');
		return new Response('ok');
	} catch {
		return new Response('database not ready', { status: 503 });
	}
}
