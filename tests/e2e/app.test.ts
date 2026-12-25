import { expect, test, type Browser, type Page } from '@playwright/test';
import { sign } from 'node:crypto';
import sharp from 'sharp';
import { DAYS } from '../../src/lib/time.ts';
import { key } from './discord-key.js';

const problems: string[] = [];
function watch(page: Page) {
	page.on('console', (m) => m.type() === 'error' && !/status of 4\d\d/.test(m.text()) && problems.push(m.text()));
	page.on('pageerror', (e) => problems.push(String(e)));
	return page;
}
test.beforeEach(async ({ page }, info) => {
	problems.length = 0;
	await page.context().setExtraHTTPHeaders({ 'x-test-address': info.testId });
	watch(page);
});
test.afterEach(() => expect(problems).toEqual([]));

async function createGroup(page: Page, name: string, size: '4' | '8' = '4') {
	await page.goto('/raid-tools/raid-planner/new');
	await expect(page.getByLabel('Time zone')).toHaveValue('Europe/Rome');
	await page.getByLabel('Group name').fill(name);
	await page.locator(`input[name=size][value="${size}"]`).check();
	await page.locator('select[name=perWeekMin]').selectOption('3');
	await expect(page.locator('select[name=perWeekMax]')).toHaveValue('3');
	await page.locator('select[name=perWeekMax]').selectOption('1');
	await expect(page.locator('select[name=perWeekMin]')).toHaveValue('1');
	await page.getByLabel('Join password').fill('join-us');
	await page.getByLabel('Leader password').fill('leader-secret');
	await page.getByRole('button', { name: 'Create group' }).click();
	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
	return page.url();
}
async function freeOn(page: Page, days: string[], from = '19:00', to = '23:00') {
	for (const day of days) await page.getByRole('button', { name: day, exact: true }).click();
	await page.locator('.quick select').first().selectOption(from);
	await page.locator('.quick select').last().selectOption(to);
	await page.getByRole('button', { name: 'Add time' }).click();
}
async function addMe(page: Page, name: string, jobs: string[], days = ['Tuesday']) {
	await page.getByRole('link', { name: 'Add my jobs and times' }).click();
	await page.getByLabel('Character name').fill(name);
	await page.getByLabel('Choose a password').fill('my-password');
	for (const job of jobs) await page.getByRole('button', { name: job, exact: true }).click();
	await freeOn(page, days);
	await page.getByRole('button', { name: 'Join as a player' }).click();
	await expect(page.getByRole('link', { name: 'My jobs and times here' })).toBeVisible();
}
async function join(browser: Browser, url: string, name: string, jobs: string[], days?: string[]) {
	const page = watch(await (await browser.newContext({ timezoneId: 'Europe/Rome' })).newPage());
	await page.goto(url);
	await page.getByLabel('Password').fill('join-us');
	await page.getByRole('button', { name: 'Enter group' }).click();
	await addMe(page, name, jobs, days);
	return page;
}
const show = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const tab = async (page: Page, name: string) => {
	const link = page.getByRole('navigation', { name: 'Group', exact: true }).getByRole('link', { name: new RegExp(`^${name}`) });
	await link.click();
	await expect(link).toHaveAttribute('aria-current', 'page');
};
const noSideScroll = async (page: Page) =>
	expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

test('a light party goes from nothing to a confirmed raid', async ({ page, browser }, info) => {
	const url = await createGroup(page, 'Four Lights');
	await addMe(page, 'Tank Tia', ['Paladin']);
	await expect(page.getByText('1 of 4 players have joined')).toBeVisible();
	const others = await Promise.all([
		join(browser, url, 'Healer Hal', ['White Mage', 'Paladin']),
		join(browser, url, 'Melee Mo', ['Samurai'])
	]);
	await page.reload();
	await expect(page.getByText('missing 1 DPS')).toBeVisible();
	const caster = await join(browser, url, 'Caster Cy', ['Red Mage']);

	await page.reload();
	await expect(page.getByRole('heading', { name: 'Tuesday 19:00' })).toBeVisible();
	await noSideScroll(page);
	await page.screenshot({ path: `test-results/group-${info.project.name}.png`, fullPage: true });
	await expect(caster.getByRole('button', { name: 'Confirm' })).toHaveCount(0);
	await page.locator('.inline select').selectOption('20:00');
	await page.getByRole('button', { name: 'Confirm', exact: true }).click();
	await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Tuesday 20:00' })).toBeVisible();

	// A player who changes their times shows up as a problem in the schedule.
	await caster.getByRole('link', { name: 'My jobs and times here' }).click();
	await caster.getByRole('button', { name: 'Tuesday', exact: true }).click();
	await caster.getByRole('button', { name: 'Remove time' }).click();
	await caster.getByRole('button', { name: 'Tuesday', exact: true }).click();
	await freeOn(caster, ['Friday']);
	await caster.getByRole('button', { name: 'Save' }).click();
	await expect(caster.getByText('This lineup no longer works')).toBeVisible();
	await expect(caster.getByText('not free')).toBeVisible();
	for (const p of [...others, caster]) await p.context().close();
});

test('passwords protect the group', async ({ page, browser }) => {
	const url = await createGroup(page, 'Private Party');
	await addMe(page, 'Keeper', ['Warrior']);
	const visitor = watch(await (await browser.newContext()).newPage());
	await visitor.goto(url);
	await expect(visitor).toHaveURL(/\/join$/);
	await expect(visitor.getByRole('heading', { name: 'Private Party' })).toBeVisible();
	expect(await visitor.content()).not.toContain('Keeper');
	for (const path of ['/me', '/manage', '/image/logo', '/players', '/notices', '/calendar', '/calendar/raids.ics', '/strats']) {
		expect((await visitor.request.get(url + path, { maxRedirects: 0 })).status()).toBe(303);
	}
	await visitor.getByLabel('Password').fill('wrong-one');
	await visitor.getByRole('button', { name: 'Enter group' }).click();
	await expect(visitor.getByText('That password is not right.')).toBeVisible();
	await visitor.getByLabel('Password').fill('join-us');
	await visitor.getByRole('button', { name: 'Enter group' }).click();
	await tab(visitor, 'Players');
	await expect(visitor.getByText('Keeper')).toBeVisible();

	// A member cannot use leader actions, even without the page.
	const origin = new URL(url).origin;
	for (const action of ['manage?/delete', 'manage?/removePlayer', 'manage?/permissions', '?/confirm', '?/cancel', 'players', 'notices?/post', 'notices?/delete', 'calendar?/cancel', 'calendar?/move', 'strats?/create', 'strats?/move', 'strats?/delete']) {
		const res = await visitor.request.post(action.startsWith('?') ? url + action : `${url}/${action}`, { form: { confirm: 'Private Party' }, headers: { origin } });
		expect(res.status()).toBe(403);
	}
	expect((await visitor.request.post(`${url}?/confirm`, { form: { a: '1' }, headers: { origin: 'https://evil.example' } })).status()).toBe(403);

	// The leader password works on the leader page, and guesses are limited.
	await visitor.getByRole('link', { name: 'Leader login' }).click();
	const guess = async (password: string) => {
		await visitor.getByLabel('Leader password').fill(password);
		const done = visitor.waitForResponse((r) => r.request().method() === 'POST');
		await visitor.getByRole('button', { name: 'Log in' }).click();
		await done;
	};
	for (let i = 0; i < 10; i++) await guess(`guess-number-${i}`);
	await guess('leader-secret');
	await expect(visitor.getByText('Too many wrong passwords')).toBeVisible();
	const [cookie] = await visitor.context().cookies();
	expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/raid-tools/raid-planner' });
	await visitor.context().close();
});

test('the leader can dress up, pause and delete the group', async ({ page }, info) => {
	const url = await createGroup(page, 'Dress Up');
	await addMe(page, 'Solo Sam', ['Samurai', 'Bard']);
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.getByRole('button', { name: 'Copy group link' }).click();
	await expect(page.getByText('Link copied')).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
	await expect(page.getByText('Link copied')).toBeHidden();
	await page.getByRole('link', { name: 'Manage group' }).click();
	const picture = await sharp({ create: { width: 1600, height: 700, channels: 3, background: '#7755aa' } }).jpeg().withExif({ IFD0: { Copyright: 'secret-place' } }).toBuffer();
	await show(page, 'Group page');
	await page.getByLabel('Short description').fill('We wipe,\nbut with style.');
	await page.getByLabel('FFLogs link').fill('https://evil.example/guild');
	await page.getByRole('button', { name: 'Save group page' }).click();
	await expect(page.getByText('must start with https://www.fflogs.com/')).toBeVisible();
	await page.getByLabel('FFLogs link').fill('https://www.fflogs.com/guild/id/1');
	await page.getByLabel('Logo').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('<svg onload=alert(1)>') });
	await page.getByRole('button', { name: 'Save group page' }).click();
	await expect(page.getByText('That file could not be read')).toBeVisible();
	await page.getByLabel('Logo').setInputFiles({ name: 'l.jpg', mimeType: 'image/jpeg', buffer: picture });
	await page.getByLabel('Group picture').setInputFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: picture });
	await page.getByRole('button', { name: 'Save group page' }).click();
	await expect(page.getByText('Group page saved.')).toBeVisible();
	const image = await page.request.get(`${url}/image/picture`);
	expect(image.headers()['content-type']).toBe('image/webp');
	expect((await image.body()).includes('secret-place')).toBe(false);

	await page.goto(`${url}/players`);
	await page.locator('select[name=locked]').selectOption('BRD');
	await expect(page.getByText('Player saved.')).toBeVisible();
	await noSideScroll(page);
	await page.screenshot({ path: `test-results/players-${info.project.name}.png`, fullPage: true });
	await page.goto(`${url}/manage`);
	await noSideScroll(page);
	await page.screenshot({ path: `test-results/manage-${info.project.name}.png`, fullPage: true });

	await show(page, 'Raids');
	await page.locator('select[name=perWeekMax]').selectOption('2');
	await page.getByRole('button', { name: 'Save raid settings' }).click();
	await expect(page.getByText('Raid settings saved.')).toBeVisible();
	await expect(page.locator('select[name=perWeekMax]')).toHaveValue('2');

	page.on('dialog', (d) => d.accept());
	await show(page, 'Players');
	await page.getByRole('button', { name: 'Reset password' }).click();
	const code = await page.getByText('New password for').locator('code').innerText();
	await page.goto(url);
	await expect(page.locator('.picture')).toBeVisible();
	await expect(page.getByText('1–2× 3 hours a week')).toBeVisible();
	await tab(page, 'Players');
	await expect(page.locator('select[name=locked]')).toHaveValue('BRD');
	await page.getByRole('link', { name: 'Add my jobs and times' }).click();
	await page.getByText('Already added yourself? Log in').click();
	await page.getByLabel('Your name').selectOption('Solo Sam');
	await page.getByLabel('Your password').fill(code);
	await page.getByRole('button', { name: 'Log in' }).click();
	await expect(page.getByLabel('Character name')).toHaveValue('Solo Sam');
	await expect(page.getByText('locked you to Bard')).toBeVisible();
	await expect(page.getByText('4 hours a week')).toBeVisible();

	await page.goto(`${url}/manage`);
	await show(page, 'Pause or delete');
	await page.getByRole('button', { name: 'Make inactive' }).click();
	await expect(page.getByText('The group is now inactive.')).toBeVisible();
	await page.goto('/raid-tools/raid-planner');
	await expect(page.getByRole('heading', { name: 'Inactive' })).toBeVisible();
	await page.goto(`${url}/manage`);
	await show(page, 'Pause or delete');
	// A wrong name says so where the leader is looking; capitals and extra spaces are fine.
	await page.getByLabel('Type Dress Up to confirm').fill('Dress');
	await page.getByRole('button', { name: 'Delete group' }).click();
	await expect(page.getByText('That is not the name of this group.')).toBeInViewport();
	await page.getByLabel('Type Dress Up to confirm').fill(' dress  up');
	await page.getByRole('button', { name: 'Delete group' }).click();
	await expect(page).toHaveURL(/raid-planner\/?$/);
	expect((await page.request.get(url)).status()).toBe(404);
});

test('default jobs, copied times and conflicts across two groups', async ({ page, browser }, info) => {
	await page.goto('/raid-tools/raid-planner/settings/jobs');
	await page.getByRole('button', { name: 'Paladin', exact: true }).click();
	await page.getByRole('button', { name: 'Warrior', exact: true }).click();
	await page.getByRole('button', { name: 'Move Warrior up' }).click();
	await expect(page.locator('ol li').first()).toContainText('Warrior');

	const urls: string[] = [];
	for (const name of ['Conflict One', 'Conflict Two']) {
		const url = await createGroup(page, name);
		urls.push(url);
		await page.getByRole('link', { name: 'Add my jobs and times' }).click();
		await expect(page.locator('ol li').first()).toContainText('Warrior');
		await page.getByLabel('Character name').fill('Busy Bee');
		await page.getByLabel('Choose a password').fill('my-password');
		if (urls.length === 1) await freeOn(page, ['Tuesday']);
		else {
			await page.getByLabel('Group to copy from').selectOption('Conflict One');
			await page.getByRole('button', { name: 'Copy times' }).click();
			await expect(page.getByText('4 hours a week')).toBeVisible();
			await page.screenshot({ path: `test-results/me-${info.project.name}.png`, fullPage: true });
			await noSideScroll(page);
		}
		await page.getByRole('button', { name: 'Join as a player' }).click();
		await expect(page.getByText('1 of 4 players have joined')).toBeVisible();
		await Promise.all([['Healer', 'Sage'], ['Melee', 'Ninja'], ['Ranged', 'Dancer']].map(async ([n, j]) => (await join(browser, url, n, [j])).context().close()));
		await page.reload();
		await page.getByRole('button', { name: 'Confirm', exact: true }).click();
		await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();
	}
	await expect(page.getByText('You have two raids at the same time')).toBeVisible();
	await page.goto(`${urls[0]}/manage`);
	await show(page, 'Pause or delete');
	await page.getByRole('button', { name: 'Make inactive' }).click();
	await expect(page.getByText('The group is now inactive.')).toBeVisible();
	await page.goto('/raid-tools/raid-planner');
	await expect(page.getByText('You have two raids at the same time')).toHaveCount(0);

	await page.goto('/raid-tools/raid-planner/settings/jobs');
	await page.getByRole('button', { name: 'Remove Paladin' }).click();
	await page.getByLabel('Conflict One').check();
	await page.getByRole('button', { name: 'Use these jobs there too' }).click();
	await expect(page.getByText('Updated 1 group.')).toBeVisible();
	await expect(page.getByLabel('Conflict One')).toHaveCount(0);
	await expect(page.getByLabel('Conflict Two')).toHaveCount(1);
});

test('times can be painted with the mouse and toggled with the keyboard', async ({ page, isMobile }) => {
	await createGroup(page, 'Grid');
	await page.getByRole('link', { name: 'Add my jobs and times' }).click();
	const cell = (name: string) => page.getByRole('checkbox', { name, exact: true });
	if (isMobile) await cell('Monday 19:00').tap();
	else {
		await cell('Monday 19:00').hover();
		await page.mouse.down();
		await cell('Monday 20:30').hover({ force: true });
		await cell('Monday 20:00').hover({ force: true });
		await page.mouse.up();
		await expect(cell('Monday 20:30')).toBeChecked();
	}
	await expect(cell('Monday 19:00')).toBeChecked();
	await cell('Tuesday 19:00').focus();
	await page.keyboard.press('Space');
	await expect(cell('Tuesday 19:00')).toBeChecked();
	await page.keyboard.press('ArrowDown');
	await expect(cell('Tuesday 19:30')).toBeFocused();
});

test('a group without a join password is entered with single-use links', async ({ page, browser }, info) => {
	await page.goto('/raid-tools/raid-planner/new');
	await page.getByLabel('Group name').fill('Invite Only');
	const leader = page.getByRole('textbox', { name: 'Leader password' });
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.getByRole('button', { name: 'Suggest a password' }).last().click();
	await expect(leader).toHaveValue(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
	await expect(leader).toHaveAttribute('type', 'text');
	const leaderPassword = await leader.inputValue();
	await expect(page.getByText('Copied', { exact: true })).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(leaderPassword);
	await page.getByRole('button', { name: 'Suggest a password' }).last().click();
	await expect(leader).not.toHaveValue(leaderPassword);
	await leader.fill(leaderPassword);
	await expect(leader).toHaveAttribute('type', 'password');
	await page.getByRole('button', { name: 'Suggest a password' }).last().click();
	await leader.fill(leaderPassword);
	await noSideScroll(page);
	await page.screenshot({ path: `test-results/new-${info.project.name}.png`, fullPage: true });
	await page.getByRole('button', { name: 'Create group' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Invite Only' })).toBeVisible();
	const url = page.url();
	await page.getByRole('link', { name: 'Manage group' }).click();
	await show(page, 'Joining');
	await page.getByLabel('How many').selectOption('2');
	await page.getByRole('button', { name: 'Create invite links' }).click();
	const first = await page.getByLabel('Invite link 1', { exact: true }).inputValue();
	const second = await page.getByLabel('Invite link 2', { exact: true }).inputValue();
	expect(first).toMatch(new RegExp(`^${url}/join#invite=[\\w-]{22}$`));
	expect(second).not.toBe(first);
	await expect(page.getByText('2 unused links')).toBeVisible();
	await noSideScroll(page);

	const open = async () => watch(await (await browser.newContext({ timezoneId: 'Europe/Rome' })).newPage());
	const guest = await open();
	const sent: string[] = [];
	guest.on('request', (r) => sent.push(r.url()));
	await guest.goto(url);
	await expect(guest.getByText('You need an invite link')).toBeVisible();
	await guest.goto(first);
	await guest.getByRole('button', { name: 'Join group' }).click();
	await addMe(guest, 'Guest Gil', ['Bard']);
	expect(sent.some((u) => u.includes(first.split('=')[1]))).toBe(false);

	// The same link does not work twice, and a member does not use one up.
	const late = await open();
	await late.goto(first);
	await late.getByRole('button', { name: 'Join group' }).click();
	await expect(late.getByText('This invite link was already used')).toBeVisible();
	await guest.goto(second);
	await expect(guest.getByRole('link', { name: 'My jobs and times here' })).toBeVisible();
	await page.reload();
	await show(page, 'Joining');
	await expect(page.getByText('1 unused link')).toBeVisible();

	// Players come back with their own password; unknown names get the same answer.
	await late.getByRole('button', { name: "I'm already a player here" }).click();
	for (const [name, password] of [['Nobody', 'my-password'], ['Guest Gil', 'wrong-one']]) {
		await late.getByLabel('Character name').fill(name);
		await late.getByLabel('Your own password').fill(password);
		const done = late.waitForResponse((r) => r.request().method() === 'POST');
		await late.getByRole('button', { name: 'Enter group' }).click();
		await done;
		await expect(late.getByText('That name and password do not match.')).toBeVisible();
	}
	await late.getByLabel('Character name').fill('guest gil');
	await late.getByLabel('Your own password').fill('my-password');
	await late.getByRole('button', { name: 'Enter group' }).click();
	await expect(late.getByRole('link', { name: 'My jobs and times here' })).toBeVisible();

	// Cancelled links stop working, and the leader password still opens the group.
	page.on('dialog', (d) => d.accept());
	await page.getByRole('button', { name: 'Cancel all unused links' }).click();
	await expect(page.getByText('All unused invite links are cancelled.')).toBeVisible();
	const other = await open();
	await other.goto(second);
	await other.getByRole('button', { name: 'Join group' }).click();
	await expect(other.getByText('This invite link was already used')).toBeVisible();
	await other.getByRole('button', { name: "I'm a leader" }).click();
	await other.getByLabel('Leader password').fill(leaderPassword);
	await other.getByRole('button', { name: 'Enter group' }).click();
	await expect(other.getByRole('link', { name: 'Manage group' })).toBeVisible();

	// With a password the group opens up again; removing it logs players out.
	await page.getByLabel('New join password').fill('join-us');
	await page.getByRole('button', { name: 'Set join password' }).click();
	await expect(page.getByText('Join password set.')).toBeVisible();
	const third = await open();
	await third.goto(url);
	await third.getByLabel('Password').fill('join-us');
	await third.getByRole('button', { name: 'Enter group' }).click();
	await expect(third.getByRole('link', { name: 'Add my jobs and times' })).toBeVisible();
	await page.getByRole('button', { name: 'Remove join password' }).click();
	await expect(page.getByText('Join password removed.')).toBeVisible();
	await third.reload();
	await expect(third.getByText('You need an invite link')).toBeVisible();
	for (const p of [guest, late, other, third]) await p.context().close();
});

test('the side menu lists groups, collapses and is remembered', async ({ page, isMobile }) => {
	await createGroup(page, 'Menu Mates');
	const link = page.getByRole('navigation').getByRole('link', { name: 'Menu Mates' });
	if (isMobile) {
		await expect(link).toBeHidden();
		await page.getByRole('button', { name: 'Open menu' }).click();
		await page.getByRole('link', { name: 'My jobs', exact: true }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'My jobs' })).toBeVisible();
		await expect(link).toBeHidden();
	} else {
		const width = async () => (await page.locator('header').first().boundingBox())!.width;
		expect(await width()).toBeGreaterThan(200);
		await page.getByRole('button', { name: 'Collapse menu' }).click();
		expect(await width()).toBeLessThan(80);
		await page.reload();
		await expect(page.getByRole('button', { name: 'Expand menu' })).toBeVisible();
		expect(await width()).toBeLessThan(80);
		await link.click();
		await expect(page.getByRole('heading', { level: 1, name: 'Menu Mates' })).toBeVisible();
	}
});

test('permissions, notices, calendar and strats', async ({ page, browser }, info) => {
	const shot = (p: Page, name: string) => p.screenshot({ path: `test-results/${name}-${info.project.name}.png`, fullPage: true });
	page.on('dialog', (d) => d.accept());
	const url = await createGroup(page, 'Second Wind');
	await addMe(page, 'Tank Tia', ['Paladin']);
	const [helper, ...rest] = await Promise.all([
		join(browser, url, 'Healer Hal', ['White Mage']),
		join(browser, url, 'Melee Mo', ['Samurai']),
		join(browser, url, 'Caster Cy', ['Red Mage']),
		join(browser, url, 'Bard Bea', ['Bard'])
	]);
	helper.on('dialog', (d) => d.accept());
	const origin = new URL(url).origin;
	const post = async (path: string, form: Record<string, string>) => (await helper.request.post(url + path, { form, headers: { origin } })).status();
	// Without permission there is nothing to use, on the page or behind it.
	await helper.goto(url);
	await expect(helper.getByRole('button', { name: 'Confirm', exact: true })).toHaveCount(0);
	await tab(helper, 'Notices');
	await expect(helper.getByLabel('New notice')).toHaveCount(0);
	expect(await post('/notices?/post', { body: 'nope' })).toBe(403);

	await page.goto(`${url}/manage`);
	const allow = page.getByRole('form', { name: 'Permissions of Healer Hal' });
	for (const name of ['Manage lineup', 'Manage calendar', 'Post notices', 'Edit strats']) {
		const saved = page.waitForResponse((r) => r.request().method() === 'POST');
		await allow.getByLabel(name).check();
		await saved;
	}
	await expect(page.getByText('Permissions saved.')).toBeVisible();
	await page.reload();
	for (const name of ['Manage lineup', 'Edit strats']) await expect(allow.getByLabel(name)).toBeChecked();
	await noSideScroll(page);
	await shot(page, 'permissions');

	// Lineup: the helper confirms the raid, but still cannot do what only leaders can.
	await helper.goto(url);
	await helper.getByRole('button', { name: 'Confirm', exact: true }).click();
	await expect(helper.getByText('Confirmed', { exact: true })).toBeVisible();
	expect(await post('/manage?/removePlayer', { id: 'x' })).toBe(403);
	expect(await post('/manage?/permissions', { id: 'x', permission: 'lineup' })).toBe(403);

	// Notices: new for others, not for the writer; the pinned one shows on the group page.
	await tab(helper, 'Notices');
	await helper.getByLabel('New notice').fill('Bring food.\n<b>Really.</b>');
	await helper.getByLabel('Pin to the top').check();
	await helper.getByRole('button', { name: 'Post' }).click();
	await expect(helper.getByText('<b>Really.</b>')).toBeVisible();
	await expect(helper.getByText('New', { exact: true })).toHaveCount(0);
	await page.goto(url);
	await expect(page.locator('.pinned')).toContainText('Bring food.');
	await expect(page.getByRole('link', { name: 'Notices 1 new' })).toBeVisible();
	await tab(page, 'Notices');
	await expect(page.getByText('New', { exact: true })).toBeVisible();
	await expect(page.getByText('Healer Hal,')).toBeVisible();
	await noSideScroll(page);
	await shot(page, 'notices');
	await page.reload();
	await expect(page.getByText('New', { exact: true })).toHaveCount(0);
	await page.getByRole('button', { name: 'Unpin notice' }).click();
	await expect(page.getByText('Pinned', { exact: true })).toHaveCount(0);
	await page.getByRole('button', { name: 'Delete notice' }).click();
	await expect(page.getByText('There are no notices yet.')).toBeVisible();

	// Calendar: one date can be moved or cancelled.
	const [melee] = rest;
	await melee.goto(`${url}/calendar`);
	await expect(melee.locator('article')).toBeVisible();
	await expect(melee.getByRole('button', { name: 'Cancel this date' })).toHaveCount(0);
	await tab(helper, 'Calendar');
	const dates = helper.locator('button.time');
	await expect(dates.first()).toContainText(/Tue .* 19:00/);
	const count = await dates.count();
	await dates.nth(1).click();
	await helper.getByRole('button', { name: 'Cancel this date' }).click();
	await expect(dates.nth(1)).toContainText('Cancelled');
	await dates.nth(2).click();
	await helper.getByRole('button', { name: 'Move this date' }).click();
	const field = helper.getByLabel('New start');
	const usual = await field.inputValue();
	const shift = (days: number, time: string) => new Date(Date.parse(`${usual}Z`) + days * 86_400_000).toISOString().slice(0, 10) + `T${time}`;
	await field.fill(shift(20, '19:00'));
	await helper.getByRole('button', { name: 'Move', exact: true }).click();
	await expect(helper.getByText('A raid can move up to 14 days.')).toBeVisible();
	await field.fill(shift(7, '20:00'));
	await helper.getByRole('button', { name: 'Move', exact: true }).click();
	await expect(helper.getByText('already has a raid at that time')).toBeVisible();
	await field.fill(shift(1, '20:30'));
	await noSideScroll(helper);
	await shot(helper, 'move');
	await helper.getByRole('button', { name: 'Move', exact: true }).click();
	await expect(dates.nth(2)).toContainText(/Wed .* 20:30/);
	await expect(helper.getByText('Moved from Tue')).toBeVisible();
	await expect(helper.getByText('not free')).toHaveCount(4);
	expect(await dates.count()).toBe(count);

	const file = await helper.request.get(`${url}/calendar/raids.ics`);
	expect(file.headers()['content-type']).toContain('text/calendar');
	const text = await file.text();
	expect(text).toContain('SUMMARY:Raid: Second Wind');
	expect(text.match(/BEGIN:VEVENT/g)!.length).toBeGreaterThanOrEqual(24);
	expect(text).toContain(shift(1, '').slice(0, 10).replaceAll('-', '') + 'T');
	const download = helper.waitForEvent('download');
	await helper.getByRole('link', { name: 'Download for your calendar app' }).click();
	expect((await download).suggestedFilename()).toBe('raids.ics');
	await helper.getByRole('button', { name: /^Undo, back to Tue/ }).click();
	await expect(dates.nth(2)).toContainText(/Tue .* 19:00/);

	await page.goto('/raid-tools/raid-planner/calendar');
	await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible();
	await expect(page.locator('main ul.card li').nth(1)).toContainText('Cancelled');
	await noSideScroll(page);
	await shot(page, 'my-calendar');
	await page.locator('main ul.card li a').nth(1).click();
	await expect(page.locator('button.time').nth(1)).toHaveAttribute('aria-current', 'true');

	// Strats: a list of links, in the order the editors choose.
	await tab(helper, 'Strats');
	const add = async (name: string, link: string) => {
		await helper.getByLabel('Name', { exact: true }).fill(name);
		await helper.getByLabel('Link', { exact: true }).fill(link);
		await helper.getByRole('button', { name: 'Add strat' }).click();
	};
	await add('Fight One', 'http://raidplan.io/plan/1');
	await expect(helper.getByText('must be complete and start with https://')).toBeVisible();
	await add('Fight One', 'https://raidplan.io/plan/1');
	await expect(helper.locator('ol li')).toHaveCount(1);
	await add('Fight Two', 'https://www.example.org/video');
	await expect(helper.locator('ol li')).toHaveCount(2);
	const link = helper.getByRole('link', { name: 'Fight Two' });
	await expect(link).toHaveAttribute('href', 'https://www.example.org/video');
	await expect(link).toHaveAttribute('rel', /noopener noreferrer/);
	await expect(link).toContainText('example.org');
	await helper.getByRole('button', { name: 'Move Fight Two up' }).click();
	await expect(helper.locator('ol li').first()).toContainText('Fight Two');
	await noSideScroll(helper);
	await shot(helper, 'strats');
	await helper.getByRole('button', { name: 'Delete Fight One' }).click();
	await expect(helper.locator('ol li')).toHaveCount(1);

	// Taken back, a permission stops working at once.
	await page.goto(`${url}/manage`);
	const saved = page.waitForResponse((r) => r.request().method() === 'POST');
	await allow.getByLabel('Edit strats').uncheck();
	await saved;
	expect(await post('/strats?/create', { title: 'nope' })).toBe(403);
	expect(await post('/strats?/delete', { id: 'x' })).toBe(403);
	expect(await post('/notices?/post', { body: 'still fine' })).toBe(200);
	await helper.reload();
	await expect(helper.locator('ol li')).toHaveCount(1);
	await expect(helper.getByRole('button', { name: 'Add strat' })).toHaveCount(0);
	for (const p of [helper, ...rest]) await p.context().close();
});

/** Logs in at the stand-in for Discord or Google, see server.js. */
async function logInAs(page: Page, person: string, provider = 'Discord') {
	await page.context().addCookies([{ name: 'person', value: person, domain: 'localhost', path: '/' }]);
	await page.getByRole('link', { name: `Continue with ${provider}` }).click();
}
const SHEET = '/raid-tools/raid-planner/account/sheet';
/** A Greed Sheet with one job. */
const sheet = (job: string, gear: Record<string, string>, have: Record<string, number> = {}) => ({
	format: 'greed-sheet', version: 2, tier: '7.4', latest: '7.4', jobs: [{ id: job, on: true }],
	tiers: { '7.4': { jobs: [{ id: job, on: true, weapon: 'raid', gear }], have } }
});

test('an account keeps groups and gear together', async ({ page, browser }, info) => {
	const me = `ann-${info.testId}`;
	const url = await createGroup(page, 'Gear Party');
	await addMe(page, 'Ann', ['Warrior']);
	expect(await (await page.request.put(SHEET, { data: { version: 0, sheet: {} } })).status()).toBe(401);

	// From the gear page through the login and back, with the same player.
	await tab(page, 'Gear');
	await page.getByRole('main').getByRole('link', { name: 'Log in' }).click();
	await page.getByRole('link', { name: 'Continue with Google' }).click();
	await expect(page.getByText('The login was cancelled.')).toBeVisible();
	await page.goto(`${url}/gear`);
	await page.getByRole('main').getByRole('link', { name: 'Log in' }).click();
	await logInAs(page, me);
	await expect(page.getByRole('button', { name: 'Share my gear' })).toBeVisible();
	await page.getByRole('button', { name: 'Share my gear' }).click();
	await expect(page.getByText('No Warrior set in Greed Sheet')).toBeVisible();

	// The picture from Discord, which only its owner can load.
	const picture = page.locator('header img[src*="/account/avatar"]:visible');
	expect(await picture.evaluate(async (img: HTMLImageElement) => (await img.decode(), img.naturalWidth))).toBe(8);
	const AVATAR = '/raid-tools/raid-planner/account/avatar';
	expect((await page.request.get(AVATAR)).headers()).toMatchObject({ 'content-type': 'image/png', 'cache-control': 'private, max-age=3600' });

	// What Greed Sheet does. A change based on an old version is refused.
	const body = { version: 0, sheet: sheet('WAR', { Body: 'raid', Head: 'tome', Ears: 'raid' }, { 'Fending/Ears/raid': 1 }) };
	expect(await (await page.request.put(SHEET, { data: body })).json()).toMatchObject({ version: 1 });
	const late = await page.request.put(SHEET, { data: body });
	expect([late.status(), (await late.json()).version]).toEqual([409, 1]);
	expect((await page.request.put(SHEET, { data: { version: 1, sheet: { format: 'other' } } })).status()).toBe(400);
	expect((await page.request.put(SHEET, { data: JSON.stringify(body), headers: { 'content-type': 'text/plain' } })).status()).toBeGreaterThanOrEqual(400);

	// Bob needs the same chest and has less.
	const bob = await join(browser, url, 'Bob', ['Paladin']);
	await bob.context().setExtraHTTPHeaders({ 'x-test-address': `bob-${info.testId}` });
	await bob.goto('/raid-tools/raid-planner/account');
	await logInAs(bob, `bob-${info.testId}`, 'Google');
	await expect(bob.getByRole('button', { name: 'Log out' })).toBeVisible();
	await bob.request.put(SHEET, { data: { version: 0, sheet: sheet('PLD', { Body: 'raid', Head: 'raid' }) } });
	await bob.goto(`${url}/gear`);
	await bob.getByRole('button', { name: 'Share my gear' }).click();
	const chest = (p: Page) => p.getByRole('listitem').filter({ has: p.locator('strong', { hasText: /^Chest$/ }) });
	await expect(chest(bob)).toHaveText(/Bob\s*then Ann/);
	await expect(bob.getByRole('button', { name: 'My order' })).toHaveCount(0);

	expect((await bob.request.get(AVATAR)).status()).toBe(404); // Google gives none
	await expect(bob.locator('header img[src*="/account/avatar"]')).toHaveCount(0);

	// The leader's order.
	await page.reload();
	await expect(page.getByText('1 of 4')).toBeVisible();
	await expect(page.getByText('for later')).toBeVisible();
	await page.getByRole('button', { name: 'My order' }).click();
	await expect(chest(page)).toHaveText(/Ann\s*then Bob/);
	await page.getByRole('button', { name: 'Move Bob up' }).click();
	await expect(chest(page)).toHaveText(/Bob\s*then Ann/);
	await noSideScroll(page);

	// On another device the account brings the group, the leader rights and the sheet.
	const other = watch(await (await browser.newContext({ extraHTTPHeaders: { 'x-test-address': `other-${info.testId}` } })).newPage());
	await other.goto('/raid-tools/raid-planner/account?to=https://evil.example/');
	await logInAs(other, me);
	await expect(other).toHaveURL(/raid-planner\/account$/);
	expect((await (await other.request.get(SHEET)).json()).version).toBe(1);
	await other.goto(`${url}/manage`);
	await expect(other.getByRole('button', { name: 'Pause or delete' })).toBeVisible();

	// A second way in, but not one that is someone else's.
	await other.goto('/raid-tools/raid-planner/account');
	await other.context().addCookies([{ name: 'person', value: `bob-${info.testId}`, domain: 'localhost', path: '/' }]);
	await other.getByRole('link', { name: 'Connect Google' }).click();
	await expect(other.getByText('already belongs to another account')).toBeVisible();
	await other.context().addCookies([{ name: 'person', value: me, domain: 'localhost', path: '/' }]);
	await other.getByRole('link', { name: 'Connect Google' }).click();
	await expect(other.getByRole('button', { name: 'Disconnect' })).toHaveCount(2);
	await other.getByRole('button', { name: 'Disconnect' }).first().click();
	await expect(other.getByRole('button', { name: 'Disconnect' })).toHaveCount(0);

	// Deleting the account logs out everywhere and removes the gear, but not the player.
	other.on('dialog', (d) => d.accept());
	await other.getByRole('button', { name: 'Delete account' }).click();
	await expect(other).toHaveURL(/raid-planner\/?$/); // once the account is gone
	await expect(other.getByRole('link', { name: 'Gear Party' })).toHaveCount(0);
	expect(await (await page.request.get(SHEET)).json()).toEqual({ available: true, account: null });
	await bob.reload();
	await expect(bob.getByRole('listitem').filter({ hasText: 'Ann' })).toContainText('Not shared');
	await bob.getByRole('button', { name: 'Stop sharing' }).click();
	await expect(bob.getByRole('heading', { name: 'M9S' })).toHaveCount(0);
	expect((await bob.request.get('/raid-tools/raid-planner/account/login/discord/callback?code=1&state=x', { maxRedirects: 0 })).headers().location).toContain('problem=failed');
});

test('a picture that Discord no longer has is replaced by an icon', async ({ page }, info) => {
	await page.goto('/raid-tools/raid-planner/account');
	await logInAs(page, `gone-${info.testId}`);
	await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
	await expect(page.locator('img[src*="/account/avatar"]')).toHaveCount(0);
	expect(await (await page.request.get(SHEET)).json()).toMatchObject({ avatar: null });
});

test('the name and picture from Discord can be updated', async ({ page }, info) => {
	const be = (person: string) => page.context().addCookies([{ name: 'person', value: person, domain: 'localhost', path: '/' }]);
	const update = page.getByRole('link', { name: 'Update name and picture' });
	const me = `kim-${info.testId}`;
	await page.goto('/raid-tools/raid-planner/account');
	await logInAs(page, me);
	await expect(page.getByRole('main').getByText(me, { exact: true })).toBeVisible();
	await be(`${me}_new`);
	await update.click();
	await expect(page.getByRole('main').getByText(`${me}_new`, { exact: true })).toBeVisible();
	await expect(page.getByRole('main').locator(`img[src$="?v=${'b'.repeat(32)}"]`)).toBeVisible();
	// Someone else's Discord in the same browser changes nothing.
	await be(`lee-${info.testId}`);
	await update.click();
	await expect(page.getByText('Nothing was changed.')).toBeVisible();
	await expect(page.getByRole('main').getByText(`${me}_new`, { exact: true })).toBeVisible();
	if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${info.project.name}.png` });
});

test('a group lives in Discord', async ({ page, browser }, info) => {
	const channel = `raids-${info.testId}`;
	const send = async (body: object, signature?: string) => {
		const data = JSON.stringify(body);
		const timestamp = String(Math.floor(Date.now() / 1000));
		return page.request.post('/raid-tools/raid-planner/discord', {
			data: Buffer.from(data),
			headers: { 'content-type': 'application/json', 'x-signature-timestamp': timestamp, 'x-signature-ed25519': signature ?? sign(null, Buffer.from(timestamp + data), key).toString('hex') }
		});
	};
	const as = (who: string, permissions: string) => ({ channel: { id: channel, name: 'raids' }, app_permissions: '3072', member: { user: { id: `${who}-${info.testId}`, username: who, avatar: null }, permissions } });
	const use = async (who: string, command: string, name: string, options: Record<string, string | number> = {}, more: object = {}) => {
		const list = Object.entries(options).map(([name, value]) => ({ name, value }));
		return (await (await send({ type: 2, ...as(who, who === 'boss' ? '16' : '0'), data: { name: command, options: [{ name, options: list }] }, ...more })).json()).data;
	};
	const posts = async (): Promise<{ id: string; content: string; components: { components: { url?: string }[] }[]; allowed_mentions: { users: string[] } }[]> => (await page.request.get(`http://localhost:4198/posts/${channel}`)).json();
	const lastPost = () => expect.poll(async () => (await posts()).at(-1)?.content ?? '');

	// Only Discord can use this address.
	expect((await send({ type: 1 }, '0'.repeat(128))).status()).toBe(401);
	expect(await (await send({ type: 1 })).json()).toEqual({ type: 1 });

	// Create a group, but only as someone who manages the channel and where the bot can write.
	const group = { name: 'Dawn *Party*', size: 4, length: 120, raids: 1, timezone: 'UTC' };
	expect((await use('mia', 'raid-setup', 'create', group)).content).toContain('Manage Channels');
	expect((await use('mia', 'raid', 'dates')).content).toContain('no group yet');
	expect((await use('boss', 'raid-setup', 'create', group, { app_permissions: '0' })).content).toContain('not allowed to write');
	expect((await use('boss', 'raid-setup', 'create', { ...group, timezone: 'Nowhere' })).content).toContain('time zone from the list');
	const made = await use('boss', 'raid-setup', 'create', group);
	expect(made.flags).toBe(68); // the answer is private, the message about the group is not
	const board = async () => (await posts())[0].content;
	expect(await board()).toContain('**Dawn \\*Party\\***');
	expect(await board()).toContain('**Players: 0 of 4**');
	expect(await board()).toMatch(/terms\.html>.*privacy\.html#discord-bot>/);
	expect(made.content).toContain('/terms.html>');
	const url: string = (await posts())[0].components[0].components[1].url!;

	// Doing it again changes nothing, but brings a deleted message back.
	expect((await use('boss', 'raid-setup', 'create', { ...group, name: 'Other' })).content).toContain('nothing was created');
	expect(await posts()).toHaveLength(1);
	const first = (await posts())[0].id;
	await page.request.delete(`http://localhost:4198/posts/${first}`);
	await use('boss', 'raid-setup', 'create', group);
	expect((await posts()).map((p) => p.content.includes('Dawn') && p.id !== first)).toEqual([true]);

	// Everyone joins and says when they can: one slot in about two hours, where a raid just fits.
	expect((await use('mia', 'raid', 'free', { day: 'Tuesday', from: '19:00', to: '23:00' })).content).toContain('/raid join');
	const start = new Date(Math.ceil(Date.now() / 1_800_000) * 1_800_000 + 5_400_000);
	const clock = (d: Date) => d.toISOString().slice(11, 16);
	const slot = { day: DAYS[(start.getUTCDay() + 6) % 7], from: clock(start), to: clock(new Date(start.getTime() + 7_200_000)) };
	for (const [who, character, first] of [['boss', 'Boss', 'PLD'], ['mia', 'Mia', 'WHM'], ['sam', 'Sam', 'SAM'], ['rei', 'Rei @everyone', 'RDM']]) {
		expect((await use(who, 'raid', 'join', { character, first })).content).toContain('You are in');
		expect((await use(who, 'raid', 'free', slot)).content).toContain(`${slot.day} ${slot.from}–${slot.to}`);
	}
	expect((await use('mia', 'raid', 'join', { character: 'Mia 2', first: 'WHM' })).content).toContain('already in as Mia');
	expect((await use('mia', 'raid', 'jobs', { first: 'WHM', second: 'SCH', third: 'WHM' })).content).toBe('Your jobs: White Mage, Scholar.');
	await expect.poll(board).toContain('**Players: 4**');
	await expect.poll(board).toContain('Mia: White Mage, Scholar\n');
	expect(await posts()).toHaveLength(1);
	expect((await use('mia', 'raid', 'busy', { day: slot.day, from: 'soon', to: '20:00' })).content).toContain('half hours');
	expect((await use('mia', 'raid', 'hours')).content).toContain('Time zone: UTC');
	const typing = { type: 4, ...as('mia', '0'), data: { name: 'raid', options: [{ name: 'hours', options: [{ name: 'timezone', value: 'new york', focused: true }] }] } };
	expect((await (await send(typing)).json()).data.choices).toEqual([{ name: 'America/New_York', value: 'America/New_York' }]);

	// The Join button: a link that works once, and none for people who are in.
	const press = async (who: string) => (await (await send({ type: 3, ...as(who, '0'), data: { custom_id: 'join' } })).json()).data;
	expect((await press('mia')).content).toContain('already in');
	const link = /<(http[^>]+#invite=[^>]+)>/.exec((await press('guest')).content)![1];
	const guest = watch(await (await browser.newContext({ extraHTTPHeaders: { 'x-test-address': `guest-${info.testId}` } })).newPage());
	await guest.goto(link);
	await guest.getByRole('button', { name: 'Join group' }).click();
	await expect(guest.getByRole('heading', { level: 1, name: 'Dawn *Party*' })).toBeVisible();
	await guest.context().close();

	// Their Discord login leads the group on the website too.
	await page.goto(url);
	await page.getByRole('main').getByRole('link', { name: 'Log in' }).click();
	await logInAs(page, `boss-${info.testId}`);
	await expect(page.getByRole('heading', { level: 1, name: 'Dawn *Party*' })).toBeVisible();
	await page.goto(`${url}/manage`);
	await page.getByRole('button', { name: 'Discord', exact: true }).click();
	await expect(page.getByText('#raids')).toBeVisible();
	await page.getByLabel('Reminder').selectOption('1440');
	await expect(page.getByText('Reminder saved.')).toBeVisible();
	await noSideScroll(page);
	await page.screenshot({ path: `test-results/discord-${info.project.name}.png`, fullPage: true });
	await page.goto(`${url}/me`);
	await expect(page.getByLabel('Ping me on Discord')).toBeChecked();
	await expect(page.getByText('everyone who can see #raids')).toBeVisible();
	await noSideScroll(page);
	await page.screenshot({ path: `test-results/discord-me-${info.project.name}.png` });
	await page.getByLabel('Ping me on Discord').uncheck();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await page.goto(`${url}/me`);
	await expect(page.getByLabel('Ping me on Discord')).not.toBeChecked();

	// Confirming posts the lineup without pings, and the reminder pings once, only who wants it.
	await page.goto(url);
	await page.getByRole('button', { name: 'Confirm', exact: true }).click();
	await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();
	const reminder = async () => (await posts()).filter((p) => p.content.startsWith('**Raid <t:'));
	await expect.poll(async () => (await reminder()).length).toBe(1);
	const [reminded] = await reminder();
	expect(reminded.content).toContain(`<t:${start.getTime() / 1000}:F>, 2 hours`);
	expect(reminded.content).toContain('Rei \\@everyone');
	expect([...reminded.allowed_mentions.users].sort()).toEqual(['mia', 'rei', 'sam'].map((w) => `${w}-${info.testId}`));
	await expect.poll(async () => (await posts()).find((p) => p.content.includes('Raid confirmed'))?.allowed_mentions.users).toEqual([]);
	await expect.poll(board).toContain(`**Next raids**\n<t:${start.getTime() / 1000}:F>`);
	expect((await use('mia', 'raid', 'dates')).content).toContain('Paladin: Boss');

	await tab(page, 'Players');
	await expect(page.getByText('everyone who can see #raids')).toBeVisible();
	await page.screenshot({ path: `test-results/discord-players-${info.project.name}.png` });

	// Changes and notices.
	await tab(page, 'Notices');
	await page.getByLabel('New notice').fill('**Food** https://example.org/a_b @here');
	await page.getByRole('button', { name: 'Post' }).click();
	await lastPost().toBe('**Notice from Boss**\n\\*\\*Food\\*\\* <https://example.org/a_b> \\@here');
	await page.waitForTimeout(2500);
	expect(await reminder()).toHaveLength(1);

	// Starting over is only for leaders, and only after a second click.
	expect((await use('mia', 'raid-setup', 'reset', {}, { member: { ...as('mia', '16').member } })).content).toContain('Only a leader');
	const ask = await use('boss', 'raid-setup', 'reset');
	const { custom_id } = ask.components[0].components[0];
	const click = async (who: string) => (await (await send({ type: 3, ...as(who, '16'), data: { custom_id } })).json()).data.content;
	expect(await board()).toContain('Mia');
	expect(await click('mia')).toContain('Only a leader');
	expect(await click('boss')).toContain('is empty again');
	await expect.poll(board).toContain('Nobody yet.');
	expect(await board()).toContain('None confirmed yet.');

	// Another channel needs a group of one's own.
	const other = { channel: { id: `blocked-${info.testId}`, name: 'other' } };
	expect((await use('mia', 'raid-setup', 'connect', { group: url.split('/').at(-1)! }, { ...other, ...{ member: { ...as('mia', '16').member } } })).content).toContain('groups you lead');
	expect((await use('boss', 'raid-setup', 'connect', { group: url.split('/').at(-1)! }, other)).content).toContain('could not write here');
	await expect.poll(board).toContain('is closed in this channel');
	expect((await use('mia', 'raid', 'dates')).content).toContain('no group yet'); // it moved away from the first one
	await page.getByLabel('New notice').fill('Nobody reads this');
	await page.getByRole('button', { name: 'Post' }).click();
	await expect(page.getByText('Notice posted.')).toBeVisible();
	await expect.poll(async () => {
		await page.goto(`${url}/manage`);
		await page.getByRole('button', { name: 'Discord', exact: true }).click();
		return page.getByText('may not write there').count();
	}).toBe(1);
	// Back in the first channel, and closed there for everyone to see.
	const again = await use('boss', 'raid-setup', 'connect', { group: url.split('/').at(-1)! });
	expect(again.content).toContain('Ready.');
	const closed = await use('boss', 'raid-setup', 'close');
	expect([closed.flags, closed.content]).toEqual([undefined, expect.stringContaining('no longer posted here')]);
	await expect.poll(async () => (await posts()).at(-1)!.content).toContain('is closed in this channel');
	await use('boss', 'raid-setup', 'connect', { group: url.split('/').at(-1)! });
	await page.reload();
	await page.getByRole('button', { name: 'Discord', exact: true }).click();
	page.on('dialog', (d) => d.accept());
	await page.getByRole('button', { name: 'Disconnect' }).click();
	await expect(page.getByText('no longer writes')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Add to Discord' })).toBeVisible();
	await noSideScroll(page);
	await page.screenshot({ path: `test-results/discord-connect-${info.project.name}.png`, fullPage: true });
});
