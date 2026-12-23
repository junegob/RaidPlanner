<script lang="ts">
	import IconButton from './IconButton.svelte';
	let { link, label }: { link: string; label: string } = $props();
	let copied = $state(false);
	async function copy() {
		await navigator.clipboard.writeText(link);
		copied = true;
		setTimeout(() => (copied = false), 3000);
	}
</script>

<div>
	<input readonly value={link} aria-label={label} onfocus={(e) => e.currentTarget.select()} />
	<IconButton type="button" icon={copied ? 'check' : 'copy'} label="Copy {label.toLowerCase()}" onclick={copy} />
	<span class="visually-hidden" role="status">{copied ? 'Link copied' : ''}</span>
</div>

<style>
	div { display: flex; gap: 8px; }
</style>
