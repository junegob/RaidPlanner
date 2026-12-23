<script lang="ts">
	import { onMount } from 'svelte';
	let { zones, value = $bindable(), guess = false }: { zones: string[]; value: string; guess?: boolean } = $props();
	const all = $derived(zones.includes(value) ? zones : [value, ...zones]);
	onMount(() => {
		if (guess) value = Intl.DateTimeFormat().resolvedOptions().timeZone || value;
	});
</script>

<select name="timezone" bind:value>
	{#each all as zone (zone)}<option value={zone}>{zone.replaceAll('_', ' ')}</option>{/each}
</select>
