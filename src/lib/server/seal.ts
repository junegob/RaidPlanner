import { canSeal, seal, unseal } from '../../../scripts/seal.js';
import { query } from './db.ts';

export { canSeal, seal, unseal };
export const sealIf = (text: string | null) => (text === null ? null : seal(text));

let done = !canSeal;
/** False until everything from before there was encryption is encrypted. */
export const allSealed = () => done;

async function sealOld() {
	const OLD = "NOT LIKE 'v1.%'";
	const people = await query<{ provider: string; subject: string; name: string | null; avatar: string | null }>(`SELECT provider, subject, name, avatar FROM identities WHERE subject ${OLD}`);
	for (const p of people) {
		await query('UPDATE identities SET subject = $3, name = $4, avatar = $5 WHERE provider = $1 AND subject = $2', [p.provider, p.subject, seal(p.subject), sealIf(p.name), sealIf(p.avatar)]);
	}
	const channels = await query<{ id: string; name: string; message: string | null }>(`SELECT channel_id AS id, channel_name AS name, message_id AS message FROM discord_channels WHERE channel_id ${OLD}`);
	for (const c of channels) {
		await query('UPDATE discord_channels SET channel_id = $2, channel_name = $3, message_id = $4 WHERE channel_id = $1', [c.id, seal(c.id), seal(c.name), sealIf(c.message)]);
	}
	if (people.length + channels.length) console.log(`Encrypted ${people.length} login(s) and ${channels.length} channel(s).`);
	done = true;
}

/** Tries until the database is there. */
export const startSealing = (): Promise<void> | void => {
	if (done) return;
	return sealOld().catch((e) => {
		console.error('Encrypting failed:', e.message);
		setTimeout(startSealing, 5000).unref();
	});
};
