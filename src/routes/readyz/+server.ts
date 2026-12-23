import { query } from '#lib/server/db.ts';
export async function GET() {
	try {
		await query('SELECT 1 FROM groups LIMIT 1');
		return new Response('ok');
	} catch {
		return new Response('database not ready', { status: 503 });
	}
}
