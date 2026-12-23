<script lang="ts">
	import '../app.css';
	import { resolve } from '$app/paths';
	let { children } = $props();
</script>

<header>
	<a class="brand" href={resolve('/')}>Raid Planner</a>
	<nav>
		<a href={resolve('/')}>My groups</a>
		<a href={resolve('/settings/jobs')}>My jobs</a>
	</nav>
</header>
<main>{@render children()}</main>
<footer>
	<a href="/privacy.html" data-sveltekit-reload>Privacy</a>
	<a href="/" data-sveltekit-reload>junegob.eu</a>
	<a href="https://github.com/junegob/RaidPlanner">Source code</a>
	<span>Unofficial fan project, not affiliated with SQUARE ENIX. FINAL FANTASY XIV © SQUARE ENIX.</span>
</footer>

<style>
	header, main, footer { width: min(100% - 2.5rem, 58rem); margin-inline: auto; }
	header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0.25rem 1.5rem; padding: 1.1rem 0; border-bottom: 2px solid var(--line); }
	.brand { font-size: 1.25rem; font-weight: 800; text-decoration: none; }
	nav { display: flex; gap: 1.25rem; }
	main { padding: 1.75rem 0 3rem; }
	footer { margin-top: auto; display: flex; flex-wrap: wrap; gap: 0.3rem 1.25rem; padding: 1.25rem 0; color: var(--muted); font-size: 0.95rem; }
</style>
