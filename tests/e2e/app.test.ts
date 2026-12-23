import { expect, test, type Browser, type Page } from '@playwright/test';
import sharp from 'sharp';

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
	await page.goto('/raid-planner/new');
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
	for (const path of ['/me', '/manage', '/image/logo']) {
		expect((await visitor.request.get(url + path, { maxRedirects: 0 })).status()).toBe(303);
	}
	await visitor.getByLabel('Password').fill('wrong-one');
	await visitor.getByRole('button', { name: 'Enter group' }).click();
	await expect(visitor.getByText('That password is not right.')).toBeVisible();
	await visitor.getByLabel('Password').fill('join-us');
	await visitor.getByRole('button', { name: 'Enter group' }).click();
	await visitor.getByRole('button', { name: /^Players/ }).click();
	await expect(visitor.getByText('Keeper')).toBeVisible();

	// A member cannot use leader actions, even without the page.
	const origin = new URL(url).origin;
	for (const action of ['manage?/delete', 'manage?/removePlayer', '?/confirm']) {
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
	expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/raid-planner' });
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

	await show(page, 'Players');
	await page.locator('select[name=locked]').selectOption('BRD');
	await expect(page.getByText('Player saved.')).toBeVisible();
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
	const code = await page.locator('code').innerText();
	await page.goto(url);
	await expect(page.locator('.picture')).toBeVisible();
	await expect(page.getByText('1–2× 3 hours a week')).toBeVisible();
	await page.getByRole('button', { name: /^Players/ }).click();
	await expect(page.getByText('job locked')).toBeVisible();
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
	await page.goto('/raid-planner');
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
	await page.goto('/raid-planner/settings/jobs');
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
	await page.goto('/raid-planner');
	await expect(page.getByText('You have two raids at the same time')).toHaveCount(0);

	await page.goto('/raid-planner/settings/jobs');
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
	await page.goto('/raid-planner/new');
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
