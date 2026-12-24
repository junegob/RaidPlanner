<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import GroupHead from '#lib/components/GroupHead.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import { zoneName } from '#lib/format.ts';
	import { describeDay, hhmm, weekMinute } from '#lib/time.ts';
	let { data, form } = $props();
	let browserZone = $state<string | null>(null);
	onMount(() => (browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone));
	const zone = $derived(data.head.zone ?? browserZone ?? data.group.timezone);
</script>

<svelte:head><title>Notices – {data.group.name}</title><meta name="robots" content="noindex" /></svelte:head>
<GroupHead group={data.group} head={data.head} isLeader={data.isLeader} isPlayer={!!data.playerId} tab="notices" {form} about="Times in {zoneName(zone)}" />

<div class="list">
	{#if data.can.notices}
		<form method="POST" action="?/post" class="card form" use:enhance>
			<label>New notice <textarea name="body" rows="3" maxlength="1000" required></textarea></label>
			<div class="actions"><button class="primary">Post</button><label class="check"><input type="checkbox" name="pinned" /> Pin to the top</label></div>
		</form>
	{/if}
	{#each data.notices as n (n.id)}
		<article class="card">
			<header>
				<p class="hint">{#if n.fresh}<b>New</b>{/if}{#if n.pinned}<b>Pinned</b>{/if}<span>{[n.author, `${describeDay(n.at, zone)} ${hhmm(weekMinute(n.at, zone))}`].filter(Boolean).join(', ')}</span></p>
				{#if data.can.notices}
					<div class="actions">
						<form method="POST" action="?/pin" use:enhance><input type="hidden" name="id" value={n.id} /><input type="hidden" name="pin" value={String(!n.pinned)} /><IconButton class="quiet" icon="pin" label={n.pinned ? 'Unpin notice' : 'Pin notice'} aria-pressed={n.pinned} /></form>
						<form method="POST" action="?/delete" use:enhance={({ cancel }) => { if (!confirm('Delete this notice?')) cancel(); }}><input type="hidden" name="id" value={n.id} /><IconButton class="quiet danger" icon="bin" label="Delete notice" /></form>
					</div>
				{/if}
			</header>
			<p class="body">{n.body}</p>
		</article>
	{:else}<p class="hint">There are no notices yet.</p>{/each}
</div>

<style>
	.list { display: grid; gap: 12px; max-width: 760px; }
	header { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 4px; }
	header p { display: flex; flex-wrap: wrap; gap: 2px 10px; }
	b { color: var(--accent); }
	header .actions { gap: 0; flex-wrap: nowrap; margin: -8px -10px -8px 0; }
	header :global([aria-pressed='true']) { color: var(--accent); }
	.body { white-space: pre-line; }
</style>
