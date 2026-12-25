<script lang="ts">
	let { channel }: { channel: string | null } = $props();
</script>

{#if channel}<p class="hint">Names, jobs, lineups and notices are also shown in Discord, to everyone who can see <strong>#{channel}</strong>.</p>{/if}
