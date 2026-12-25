<script lang="ts">
	import { enhance } from '$app/forms';
	import InDiscord from '#lib/components/InDiscord.svelte';
	import GroupHead from '#lib/components/GroupHead.svelte';
	import JobIcon from '#lib/components/JobIcon.svelte';
	import { jobName } from '#lib/jobs.ts';
	let { data, form } = $props();
</script>

<svelte:head><title>Players – {data.group.name}</title><meta name="robots" content="noindex" /></svelte:head>
<GroupHead group={data.group} head={data.head} isLeader={data.isLeader} isPlayer={!!data.playerId} tab="players" {form} about="Room for {data.maxPlayers} players, including subs" />

{#if data.channel}<div class="discord"><InDiscord channel={data.channel} /></div>{/if}
<ul class="card">
	{#each data.players as p (p.id)}
		<li>
			<strong>{p.name}{#if p.id === data.playerId}{' '}<span class="hint">(you)</span>{/if}</strong>
			<span class="icons">{#each p.lockedJob && !data.can.lineup ? [p.lockedJob] : p.jobs as j (j)}<JobIcon job={j} size={26} label />{/each}</span>
			{#if data.can.lineup}
				<form method="POST" class="actions" onchange={(e) => e.currentTarget.requestSubmit()} use:enhance={() => async ({ update }) => update({ reset: false })}>
					<input type="hidden" name="id" value={p.id} />
					<select name="locked" aria-label="Job of {p.name}" value={p.lockedJob ?? ''}>
						<option value="">Planner decides</option>
						{#each [...new Set([...p.jobs, ...(p.lockedJob ? [p.lockedJob] : [])])] as j (j)}<option value={j}>Always {jobName(j)}</option>{/each}
					</select>
					<label class="check"><input type="checkbox" name="always" checked={p.alwaysIn} /> Always in</label>
				</form>
			{:else}<span class="hint">{[p.lockedJob && 'job locked', p.alwaysIn && 'always in'].filter(Boolean).join(', ')}</span>{/if}
		</li>
	{:else}<li class="hint">Nobody has added their jobs yet.</li>{/each}
</ul>

<style>
	.discord { margin-bottom: 12px; }
	ul { padding-block: 6px; }
	li { display: grid; grid-template-columns: minmax(0, 200px) minmax(0, 1fr) auto; align-items: center; gap: 6px 16px; min-height: 52px; padding: 8px 0; }
	li + li { border-top: 1px solid var(--line); }
	strong { font-weight: 600; overflow-wrap: anywhere; }
	.icons { display: flex; flex-wrap: wrap; gap: 5px; }
	.actions { gap: 4px 14px; }
	select { width: 190px; }
	@media (max-width: 700px) { li { grid-template-columns: minmax(0, 1fr) auto; } li > .hint, li > form { grid-column: 1 / -1; } li > .hint:empty { display: none; } }
</style>
