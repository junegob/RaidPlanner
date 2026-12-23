// Runs the real migrations and then the production build. Uses the Postgres in
// E2E_DATABASE_URL (must be empty), or else starts an in-memory stand-in.
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';

/** @type {import('node:child_process').ChildProcess | undefined} */
let db;
if (process.env.E2E_DATABASE_URL) process.env.DATABASE_URL = process.env.E2E_DATABASE_URL;
else {
	db = spawn('node', ['scripts/dev-db.js', '54331'], { stdio: ['ignore', 'pipe', 'inherit'] });
	await once(/** @type {import('node:stream').Readable} */ (db.stdout), 'data');
	process.env.DATABASE_URL = 'postgres://postgres@127.0.0.1:54331/postgres';
	process.env.DB_POOL_MAX = '1'; // the stand-in mixes up simultaneous connections
}
if (spawnSync('node', ['scripts/migrate.js'], { stdio: 'inherit' }).status) process.exit(1);
const app = spawn('node', ['build'], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM', 'exit']) process.on(signal, () => { app.kill(); db?.kill(); if (signal !== 'exit') process.exit(); });
app.on('exit', () => process.exit());
