// Starts a fresh in-memory database, runs the real migrations and then the production build.
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';

const db = spawn('node', ['scripts/dev-db.js', '54331'], { stdio: ['ignore', 'pipe', 'inherit'] });
await once(db.stdout, 'data');
if (spawnSync('node', ['scripts/migrate.js'], { stdio: 'inherit' }).status) process.exit(1);
const app = spawn('node', ['build'], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM', 'exit']) process.on(signal, () => { app.kill(); db.kill(); if (signal !== 'exit') process.exit(); });
app.on('exit', () => process.exit());
