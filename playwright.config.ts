import { defineConfig, devices } from '@playwright/test';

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
		url: 'http://localhost:4199/raid-tools/raid-planner/readyz',
		env: { PORT: '4199', ORIGIN: 'http://localhost:4199', BODY_SIZE_LIMIT: '11M', TEST_ONLY_SCRYPT_LOG_N: '10', ADDRESS_HEADER: 'x-test-address', TEST_ONLY_OAUTH_URL: 'http://localhost:4198', DATA_KEY: '07'.repeat(32), DISCORD_BOT_TOKEN: 'bot-token', DISCORD_CLIENT_ID: 'discord', DISCORD_CLIENT_SECRET: 'discord-secret', GOOGLE_CLIENT_ID: 'google', GOOGLE_CLIENT_SECRET: 'google-secret' }
	}
});
