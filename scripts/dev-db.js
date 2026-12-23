// A local Postgres for development and tests: PGlite behind a normal Postgres port.
//   node scripts/dev-db.js [port] [folder]      Without a folder, data is kept in memory.
import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const port = Number(process.argv[2] ?? 54329);
const folder = process.argv[3];
if (folder) mkdirSync(folder, { recursive: true });
const db = await PGlite.create(folder);
const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 10 });
await server.start();
console.log(`Database ready on 127.0.0.1:${port}`);
for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, async () => {
		await server.stop();
		await db.close();
		process.exit(0);
	});
}
