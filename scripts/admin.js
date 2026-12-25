// Moderation, run inside the app pod:
//   node scripts/admin.js list
//   node scripts/admin.js delete-group <code>
//   node scripts/admin.js delete-images <code>
//   node scripts/admin.js delete-account <discord|google> <id>
import pg from 'pg';
import { seal } from './seal.js';

const [command, code, subject] = process.argv.slice(2);
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
	if (command === 'list') {
		const { rows } = await client.query(
			`SELECT code, name, active, last_used_at::date::text AS last_used,
			        (SELECT count(*)::int FROM players p WHERE p.group_id = g.id) AS players,
			        (SELECT count(*)::int FROM images i WHERE i.group_id = g.id) AS images
			 FROM groups g ORDER BY last_used_at DESC`
		);
		console.table(rows);
	} else if (command === 'delete-group' && code) {
		const { rowCount } = await client.query('DELETE FROM groups WHERE code = $1', [code]);
		console.log(rowCount ? `Deleted group ${code}.` : `There is no group ${code}.`);
	} else if (command === 'delete-images' && code) {
		const { rowCount } = await client.query(
			'DELETE FROM images USING groups WHERE images.group_id = groups.id AND groups.code = $1',
			[code]
		);
		console.log(`Deleted ${rowCount} image(s) from group ${code}.`);
	} else if (command === 'delete-account' && code && subject) {
		const { rowCount } = await client.query(
			'DELETE FROM accounts USING identities i WHERE i.account_id = accounts.id AND i.provider = $1 AND i.subject = $2',
			[code, seal(subject)]
		);
		console.log(rowCount ? 'Deleted the account.' : 'There is no such account.');
	} else {
		console.log('Use: list | delete-group <code> | delete-images <code> | delete-account <discord|google> <id>');
		process.exitCode = 1;
	}
} finally {
	await client.end();
}
