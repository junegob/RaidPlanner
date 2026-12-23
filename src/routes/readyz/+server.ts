import { query } from '#lib/server/db.ts';
export async function GET() {
	try {
		// Name the newest column, so that this version only gets visitors once its migration ran.
		await query('SELECT raids_per_week_min FROM groups LIMIT 1');
		return new Response('ok');
	} catch {
		return new Response('database not ready', { status: 503 });
	}
}
