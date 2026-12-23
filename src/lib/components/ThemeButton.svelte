<script lang="ts">
	import { onMount } from 'svelte';
	import IconButton from './IconButton.svelte';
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
</script>

<IconButton type="button" class="quiet" icon={dark ? 'sun' : 'moon'} label={dark ? 'Light mode' : 'Dark mode'} onclick={toggle} />
