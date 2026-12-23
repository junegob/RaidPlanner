<script lang="ts">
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
	<button type="button" onclick={copy} aria-label="Copy {label.toLowerCase()}">{copied ? 'Copied' : 'Copy'}</button>
	<span class="visually-hidden" role="status">{copied ? 'Link copied' : ''}</span>
</div>

<style>
	div { display: flex; gap: 8px; }
	button { min-width: 84px; }
</style>
