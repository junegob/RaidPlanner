<script lang="ts">
	import { enhance } from '$app/forms';
	import GroupHead from '#lib/components/GroupHead.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	let { data, form } = $props();
	const host = (url: string) => new URL(url).host.replace(/^www\./, '');
</script>

<svelte:head><title>Strats – {data.group.name}</title><meta name="robots" content="noindex" /></svelte:head>
<GroupHead group={data.group} head={data.head} isLeader={data.isLeader} isPlayer={!!data.playerId} tab="strats" {form} about="Links to guides, videos and plans" />

<div class="list">
	{#if data.strats.length}
		<ol class="card">
			{#each data.strats as s, i (s.id)}
				<li>
					<a href={s.url} target="_blank" rel="noopener noreferrer nofollow"><strong>{s.title}</strong><small>{host(s.url)}</small></a>
					{#if data.can.strats}
						<form method="POST" action="?/move" use:enhance>
							<input type="hidden" name="id" value={s.id} />
							<IconButton class="quiet" icon="up" name="to" value="up" disabled={i === 0} label="Move {s.title} up" />
							<IconButton class="quiet" icon="down" name="to" value="down" disabled={i === data.strats.length - 1} label="Move {s.title} down" />
						</form>
						<form method="POST" action="?/delete" use:enhance={({ cancel }) => { if (!confirm(`Delete the link to ${s.title}?`)) cancel(); }}><input type="hidden" name="id" value={s.id} /><IconButton class="quiet danger" icon="bin" label="Delete {s.title}" /></form>
					{/if}
				</li>
			{/each}
		</ol>
	{:else}<p class="hint">There are no strats yet.</p>{/if}
	{#if data.can.strats}
		<form method="POST" action="?/create" class="card new" use:enhance>
			<label>Name <input name="title" maxlength="80" required autocomplete="off" /></label>
			<label>Link <input name="url" type="url" maxlength="500" required autocomplete="off" placeholder="https://…" /></label>
			<IconButton class="primary" icon="plus" label="Add strat" />
		</form>
	{/if}
</div>

<style>
	.list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; max-width: 760px; }
	ol { padding: 6px; }
	li { display: flex; align-items: center; }
	li + li { border-top: 1px solid var(--line); }
	li a { flex: 1; min-width: 0; padding: 10px 14px; border-radius: 8px; color: inherit; text-decoration: none; }
	li a:hover { background: var(--raised); }
	li form { display: flex; }
	strong { display: block; font-weight: 600; overflow-wrap: anywhere; }
	small { color: var(--muted); font-size: 13px; }
	.new { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto; align-items: end; gap: 10px; }
	@media (max-width: 560px) { .new { grid-template-columns: minmax(0, 1fr) auto; } .new label:first-child { grid-column: 1 / -1; } }
</style>
