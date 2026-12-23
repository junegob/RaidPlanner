import { defineConfig, devices } from '@playwright/test';

const env = { DATABASE_URL: 'postgres://postgres@127.0.0.1:54331/postgres' };
export default defineConfig({
	testDir: 'tests/e2e',
	fullyParallel: true,
	workers: 2,
	timeout: 90_000,
	expect: { timeout: 15_000 },
	use: { actionTimeout: 15_000, baseURL: 'http://localhost:4199', timezoneId: 'Europe/Rome', locale: 'en-GB' },
	projects: [
		{ name: 'desktop', use: { ...devices['Desktop Chrome'], timezoneId: 'Europe/Rome' } },
		{ name: 'phone', use: { ...devices['Pixel 7'], timezoneId: 'Europe/Rome' } }
	],
	webServer: {
		command: 'node tests/e2e/server.js',
		url: 'http://localhost:4199/raid-planner/readyz',
		env: { ...env, PORT: '4199', ORIGIN: 'http://localhost:4199', BODY_SIZE_LIMIT: '11M', DB_POOL_MAX: '3', TEST_ONLY_SCRYPT_LOG_N: '10', ADDRESS_HEADER: 'x-test-address' }
	}
});
