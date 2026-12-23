// Applies new files from migrations/ in order. Safe to run again.
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const folder = new URL('../migrations/', import.meta.url);
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
	await client.query('SELECT pg_advisory_lock(714001)');
	await client.query(
		'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())'
	);
	const { rows } = await client.query('SELECT name FROM schema_migrations');
	const applied = new Set(rows.map((r) => r.name));
	for (const name of (await readdir(folder)).filter((f) => f.endsWith('.sql')).sort()) {
		if (applied.has(name)) continue;
		await client.query('BEGIN');
		try {
			await client.query(await readFile(new URL(name, folder), 'utf8'));
			await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
			await client.query('COMMIT');
		} catch (error) {
			await client.query('ROLLBACK');
			throw error;
		}
		console.log(`Applied ${name}`);
	}
	console.log('The database is up to date.');
} finally {
	await client.end();
}
