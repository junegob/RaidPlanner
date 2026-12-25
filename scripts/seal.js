// Encrypts what identifies people at Discord and Google before it goes into the database.
// Also used by admin.js, which runs outside the build.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync } from 'node:crypto';

const PREFIX = 'v1.';
const secret = process.env.DATA_KEY ?? '';
if (secret && !/^[0-9a-f]{64}$/.test(secret)) throw new Error('DATA_KEY must be 64 hexadecimal characters: openssl rand -hex 32');
const derive = (/** @type {string} */ use) => Buffer.from(hkdfSync('sha256', Buffer.from(secret, 'hex'), '', use, 32));
const keys = secret ? { cipher: derive('encrypt'), nonce: derive('nonce') } : null;

/** Without a key there are no accounts and no bot, so that nothing is ever stored in the open. */
export const canSeal = !!keys;

/**
 * The same text always gives the same result, so that the database can still find and compare it.
 * The nonce depends on the text, so it is never used for two different ones.
 * @param {string} text
 */
export function seal(text) {
	if (!keys) throw new Error('DATA_KEY is not set');
	const nonce = createHmac('sha256', keys.nonce).update(text).digest().subarray(0, 12);
	const cipher = createCipheriv('aes-256-gcm', keys.cipher, nonce);
	const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
	return PREFIX + Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64url');
}

/**
 * Null when there is nothing, or when it cannot be read with this key.
 * @param {string | null | undefined} sealed
 */
export function unseal(sealed) {
	if (!keys || !sealed?.startsWith(PREFIX)) return null;
	try {
		const all = Buffer.from(sealed.slice(PREFIX.length), 'base64url');
		const decipher = createDecipheriv('aes-256-gcm', keys.cipher, all.subarray(0, 12), { authTagLength: 16 });
		decipher.setAuthTag(all.subarray(12, 28));
		return Buffer.concat([decipher.update(all.subarray(28)), decipher.final()]).toString('utf8');
	} catch {
		console.error('Something in the database does not fit DATA_KEY.');
		return null;
	}
}
