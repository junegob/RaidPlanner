import { createPrivateKey, createPublicKey } from 'node:crypto';

/** The key of the stand-in for Discord. It signs nothing real. */
export const key = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.alloc(32, 7)]), format: 'der', type: 'pkcs8' });
export const verifyKey = Buffer.from(String(createPublicKey(key).export({ format: 'jwk' }).x), 'base64url').toString('hex');
