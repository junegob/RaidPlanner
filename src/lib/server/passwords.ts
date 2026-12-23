import { randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

// The browser tests lower this; never do that for a real site.
const COST = { N: 2 ** Number(process.env.TEST_ONLY_SCRYPT_LOG_N ?? 15), r: 8, p: 3 };
const KEY = 32;

// Each hash needs 32 MB, so only two run at once.
let running = 0;
const waiting: (() => void)[] = [];
async function derive(password: string, salt: Buffer, cost: ScryptOptions): Promise<Buffer> {
	if (running >= 2) await new Promise<void>((go) => waiting.push(go));
	else running++;
	try {
		return await new Promise((resolve, reject) =>
			scrypt(password.normalize('NFKC'), salt, KEY, { ...cost, maxmem: 64 * 1024 * 1024 }, (e, key) =>
				e ? reject(e) : resolve(key)
			)
		);
	} finally {
		const next = waiting.shift();
		if (next) next();
		else running--;
	}
}

export async function hashPassword(password: string) {
	const salt = randomBytes(16);
	const key = await derive(password, salt, COST);
	return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string) {
	const [, N, r, p, salt, key] = stored.split('$');
	const expected = Buffer.from(key, 'base64');
	const actual = await derive(password, Buffer.from(salt, 'base64'), { N: +N, r: +r, p: +p });
	return timingSafeEqual(actual, expected);
}

/** Fits no password. Checking it takes as long as checking a real one. */
export const unknownPlayerHash = ['scrypt', COST.N, COST.r, COST.p, randomBytes(16).toString('base64'), randomBytes(KEY).toString('base64')].join('$');

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const randomText = (length: number) =>
	Array.from({ length }, () => LETTERS[randomInt(LETTERS.length)]).join('');
