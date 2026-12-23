<script lang="ts">
	import { onMount } from 'svelte';
	let dark = $state<boolean | null>(null);
	onMount(() => {
		const system = matchMedia('(prefers-color-scheme: dark)');
		const read = () => (dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : system.matches);
		read();
		system.addEventListener('change', read);
		return () => system.removeEventListener('change', read);
	});
	function toggle() {
		dark = !dark;
		const theme = dark ? 'dark' : 'light';
		document.documentElement.dataset.theme = theme;
		try {
			localStorage.setItem('raid-planner:theme', theme);
		} catch {
			// lasts until the page closes
		}
	}
	const label = $derived(dark ? 'Light mode' : 'Dark mode');
</script>

<button type="button" aria-label={label} title={label} onclick={toggle}>
	<svg viewBox="0 0 24 24" aria-hidden="true">
		{#if dark}<circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
		{:else}<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />{/if}
	</svg>
</button>

<style>
	button { padding: 9px; margin-right: -9px; background: none; color: var(--muted); }
	button:hover { color: var(--text); }
	svg { display: block; width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
</style>
