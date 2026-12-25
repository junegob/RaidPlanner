import { beforeEach, expect, it, vi } from 'vitest';

const load = async (key?: string) => {
	vi.resetModules();
	vi.stubEnv('DATA_KEY', key);
	return import('../scripts/seal.js');
};
beforeEach(() => vi.unstubAllEnvs());

it('hides text, but finds it again', async () => {
	const { seal, unseal } = await load('1'.repeat(64));
	const id = '123456789012345678';
	expect(seal(id)).toBe(seal(id));
	expect(seal(id)).not.toContain(id);
	expect(seal(id)).not.toBe(seal('123456789012345679'));
	for (const text of [id, 'Žofie 🎲', '']) expect(unseal(seal(text))).toBe(text);
	expect([unseal(null), unseal(undefined), unseal('plain')]).toEqual([null, null, null]);
});
it('reads nothing that was changed or belongs to another key', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const sealed = (await load('1'.repeat(64))).seal('someone');
	const { unseal } = await load('2'.repeat(64));
	expect(unseal(sealed)).toBeNull();
	const same = await load('1'.repeat(64));
	expect(same.unseal(sealed.slice(0, -2) + (sealed.endsWith('AA') ? 'BB' : 'AA'))).toBeNull();
	expect(same.unseal('v1.short')).toBeNull();
});
it('does nothing without a key, and refuses a bad one', async () => {
	const { canSeal, seal } = await load('');
	expect(canSeal).toBe(false);
	expect(() => seal('x')).toThrow();
	await expect(load('secret')).rejects.toThrow('64 hexadecimal');
});
