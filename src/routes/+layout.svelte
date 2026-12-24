<script lang="ts">
	import '#lib/formal/formal.css';
	import '../app.css';
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import GroupLogo from '#lib/components/GroupLogo.svelte';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Logo from '#lib/components/Logo.svelte';
	import ThemeButton from '#lib/components/ThemeButton.svelte';
	let { data, children } = $props();

	// On a wide screen the menu shrinks to icons and stays that way; on a phone it opens and closes.
	let phone = $state(false);
	let small = $state(false);
	let open = $state(false);
	onMount(() => {
		small = document.documentElement.dataset.menu === 'small';
		const narrow = matchMedia('(max-width: 800px)');
		const read = () => (phone = narrow.matches);
		read();
		narrow.addEventListener('change', read);
		return () => narrow.removeEventListener('change', read);
	});
	// The login of someone who last came when the app was at /raid-planner. See routes/moved.
	onMount(async () => {
		if (data.groups.length) return;
		try {
			const response = await fetch('/raid-planner/session');
			if (response.ok && (await response.json()).moved) location.reload();
		} catch {
			// They can still log in again.
		}
	});
	afterNavigate(() => (open = false));
	function toggle() {
		if (phone) return void (open = !open);
		small = !small;
		document.documentElement.dataset.menu = small ? 'small' : 'full';
		try {
			localStorage.setItem('raid-planner:menu', small ? 'small' : 'full');
		} catch {
			// lasts until the page closes
		}
	}
	const label = $derived(phone ? (open ? 'Close menu' : 'Open menu') : small ? 'Expand menu' : 'Collapse menu');
	const active = $derived(data.groups.filter((g) => g.active));
</script>

{#snippet item(href: string, icon: IconName, text: string, current: boolean)}
	<a {href} title={small ? text : undefined} aria-current={current ? 'page' : undefined}><Icon name={icon} /><span class="text">{text}</span></a>
{/snippet}

<div class={['shell', { open }]}>
	<header>
		<div class="top">
			<a class="brand" href={resolve('/')} title="Raid Planner"><Logo /><span class="text">Raid Planner</span></a>
			<IconButton type="button" class="quiet" icon={phone ? (open ? 'cross' : 'bars') : 'menu'} {label} aria-expanded={phone ? open : !small} aria-controls="menu" onclick={toggle} />
		</div>
		<div class="menu" id="menu">
			<nav aria-label="Pages">
				{@render item(resolve('/'), 'groups', 'My groups', page.route.id === '/')}
				{#if active.length}{@render item(resolve('/calendar'), 'calendar', 'Calendar', page.route.id === '/calendar')}{/if}
				{@render item(resolve('/settings/jobs'), 'jobs', 'My jobs', page.route.id === '/settings/jobs')}
				{@render item(resolve('/new'), 'plus', 'New group', page.route.id === '/new')}
				{#if active.length}
					<ul aria-label="Groups">
						{#each active as g (g.code)}
							<li>
								<a href={resolve('/g/[code]', { code: g.code })} title={small ? g.name : undefined} aria-current={page.params.code === g.code ? (page.route.id === '/g/[code]' ? 'page' : 'true') : undefined}>
									<GroupLogo group={g} size={22} /><span class="text">{g.name}</span>
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			</nav>
			<div class="foot"><ThemeButton /></div>
		</div>
	</header>
	<div class="page">
		<main>{@render children()}</main>
		<footer>
			<p><a href="/" data-sveltekit-reload>junegob.eu</a> <a href="/privacy.html" data-sveltekit-reload>Privacy</a> <a href="https://github.com/junegob/RaidPlanner">Source</a></p>
			<p>Unofficial, not affiliated with Square Enix. FINAL FANTASY XIV © SQUARE ENIX.</p>
		</footer>
	</div>
</div>

<style>
	.shell { display: grid; grid-template-columns: 236px minmax(0, 1fr); min-height: 100vh; min-height: 100dvh; }
	header { position: sticky; top: 0; z-index: 4; display: flex; flex-direction: column; gap: 18px; height: 100vh; height: 100dvh; padding: 16px 12px 12px; background: var(--panel); border-right: 1px solid var(--line); }
	.top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
	.brand { display: flex; align-items: center; gap: 10px; padding-left: 8px; color: inherit; font-size: 17px; font-weight: 700; text-decoration: none; white-space: nowrap; }
	.menu { flex: 1; display: flex; flex-direction: column; min-height: 0; }
	nav { flex: 1; display: grid; align-content: start; gap: 2px; overflow-y: auto; }
	nav a { display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 6px 10px; border-radius: 8px; color: var(--muted); font-weight: 600; text-decoration: none; }
	nav a:hover { background: var(--raised); color: var(--text); }
	nav a[aria-current] { background: var(--tint); color: var(--text); }
	nav a[aria-current] > :global(svg) { color: var(--accent); }
	nav a :global(svg) { width: 22px; }
	nav .text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	ul { display: grid; gap: 2px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
	.foot { padding-top: 8px; }
	.page { display: flex; flex-direction: column; width: 100%; max-width: 1180px; min-width: 0; padding: 26px 32px 0; }
	main { flex: 1; }
	footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 24px; margin-top: 36px; padding-bottom: 16px; font-size: 11px; color: var(--muted); }
	footer p:first-child { display: flex; flex-wrap: wrap; gap: 4px 16px; }
	footer a { color: inherit; }

	@media (min-width: 801px) {
		:global([data-menu='small']) .shell { grid-template-columns: 66px minmax(0, 1fr); }
		:global([data-menu='small']) .text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
		:global([data-menu='small']) .top { flex-direction: column; }
		:global([data-menu='small']) .brand { padding: 7px 0; }
	}
	@media (max-width: 800px) {
		.shell { display: block; }
		header { height: auto; max-height: 100dvh; gap: 0; padding: 8px 14px; border-right: 0; border-bottom: 1px solid var(--line); }
		.brand { padding: 0; }
		.menu { display: none; padding-top: 8px; }
		.open .menu { display: flex; }
		nav a { min-height: 44px; }
		.page { min-height: calc(100dvh - 57px); padding: 18px 14px 0; }
	}
</style>
