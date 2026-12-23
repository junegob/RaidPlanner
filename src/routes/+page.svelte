<script lang="ts">
	import { resolve } from '$app/paths';
	import Conflicts from '#lib/components/Conflicts.svelte';
	let { data } = $props();
	const active = $derived(data.groups.filter((g) => g.active));
	const inactive = $derived(data.groups.filter((g) => !g.active));
</script>

<svelte:head>
	<title>Raid Planner for FFXIV</title>
	<meta name="description" content="Find raid times and a party for your FFXIV static: everyone enters their jobs and free times, the planner does the rest." />
</svelte:head>

{#snippet list(groups: typeof data.groups)}
	<ul>
		{#each groups as g (g.code)}
			<li>
				<a class="card" href={resolve('/g/[code]', { code: g.code })}>
					{#if g.logo}<img src="{resolve('/g/[code]/image/[kind]', { code: g.code, kind: 'logo' })}?v={g.logo}" alt="" width="48" height="48" />{/if}
					<span>
						<strong>{g.name}</strong>
						<small>
							{g.size} players{#if g.is_leader}, you lead{/if}{#if g.player}, you are {g.player}{:else}, you have not added your jobs{/if}
						</small>
					</span>
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<Conflicts conflicts={data.conflicts} />

{#if data.groups.length}
	<div class="top"><h1>My groups</h1><a class="button" href={resolve('/new')}>Create a group</a></div>
	{#if active.length}{@render list(active)}{/if}
	{#if inactive.length}<section><h2>Inactive</h2>{@render list(inactive)}</section>{/if}
	<p class="hint">This list is kept for this browser. On another device, open the group link and log in again.</p>
{:else}
	<h1>Find a raid night that works</h1>
	<p class="lead">Everyone in your FFXIV group enters the jobs they can play and when they are free. The planner finds the times and decides who plays what.</p>
	<p><a class="button" href={resolve('/new')}>Create a group</a></p>
	<p class="hint">Joining a group? Open the link your leader sent you.</p>
{/if}

<style>
	.top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.75rem; margin-bottom: 1.25rem; }
	.lead { max-width: 38rem; margin: 0.75rem 0 1.5rem; font-size: 1.15rem; }
	ul { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr)); gap: 0.75rem; }
	.card { display: flex; gap: 0.9rem; align-items: center; height: 100%; text-decoration: none; border: 2px solid transparent; }
	.card:hover { border-color: var(--accent); color: inherit; }
	img { border-radius: 6px; object-fit: contain; }
	strong { display: block; font-size: 1.15rem; overflow-wrap: anywhere; }
	small { color: var(--muted); font-size: 0.95rem; }
</style>
