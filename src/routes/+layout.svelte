<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import ThemeButton from '#lib/components/ThemeButton.svelte';
	let { children } = $props();
	const jobs = $derived(page.route.id === '/settings/jobs');
</script>

<header>
	<a class="brand" href={resolve('/')}>Raid Planner</a>
	<nav aria-label="Pages">
		<a href={resolve('/')} aria-current={jobs ? undefined : page.route.id === '/' ? 'page' : 'true'}>Groups</a>
		<a href={resolve('/settings/jobs')} aria-current={jobs ? 'page' : undefined}>My jobs</a>
	</nav>
	<ThemeButton />
</header>
<main>{@render children()}</main>
<footer>
	<p><a href="/" data-sveltekit-reload>junegob.eu</a> <a href="/privacy.html" data-sveltekit-reload>Privacy</a> <a href="https://github.com/junegob/RaidPlanner">Source code</a></p>
	<p>Unofficial fan project, not affiliated with or endorsed by Square Enix. FINAL FANTASY XIV © SQUARE ENIX.</p>
</footer>

<style>
	header { display: flex; align-items: center; gap: 28px; padding: 18px 0; }
	.brand { font: 400 25px/1.2 Marcellus, Georgia, serif; color: inherit; text-decoration: none; }
	nav { display: flex; gap: 4px; margin-right: auto; }
	nav a { padding: 7px 16px; border-radius: 8px; color: var(--muted); font-weight: 600; text-decoration: none; }
	nav a:hover { color: var(--text); }
	nav a[aria-current] { background: var(--raised); color: var(--text); }
	main { flex: 1; padding-top: 6px; }
	footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 20px; margin-top: 40px; padding: 10px 0 14px; font-size: 12px; color: var(--muted); }
	footer a { color: inherit; margin-right: 8px; }
	@media (max-width: 640px) {
		header { flex-wrap: wrap; gap: 6px 12px; padding: 12px 0; }
		.brand { margin-right: auto; }
		nav { order: 1; width: 100%; }
		nav a { flex: 1; text-align: center; padding: 9px; }
	}
</style>
