<script lang="ts">
	import { resolve } from '$app/paths';
	import Conflicts from '#lib/components/Conflicts.svelte';
	import GroupLogo from '#lib/components/GroupLogo.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LineupList from '#lib/components/LineupList.svelte';
	let { data } = $props();
	const active = $derived(data.groups.filter((g) => g.active));
	const inactive = $derived(data.groups.filter((g) => !g.active));
	const example = [['Aldis', 'PLD'], ['Mina', 'WAR'], ['Sorrel', 'WHM'], ['Yuki', 'SGE'], ['Koh', 'SAM'], ['Rhesh', 'VPR'], ['Lio', 'DNC'], ['Tataru', 'PCT']];
	const names = Object.fromEntries(example.map(([n]) => [n, n]));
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
					<GroupLogo group={g} size={48} />
					<span class="about">
						<strong>{g.name}</strong>
						<small>{g.players < g.size ? `${g.players} of ${g.size}` : g.players} players, {g.raids ? `${g.raids} ${g.raids === 1 ? 'raid' : 'raids'} a week` : 'nothing confirmed yet'}</small>
						<small>{[g.player ? `You are ${g.player}` : 'You have not added your jobs', g.is_leader && 'leader'].filter(Boolean).join(', ')}</small>
					</span>
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

{#if data.groups.length}
	<div class="top">
		<h1>My groups</h1>
		<a class="button icon primary" href={resolve('/new')} aria-label="Create a group" title="Create a group"><Icon name="plus" /></a>
	</div>
	<div class="conflicts"><Conflicts conflicts={data.conflicts} /></div>
	{#if active.length}{@render list(active)}{/if}
	{#if inactive.length}<h2>Inactive</h2>{@render list(inactive)}{/if}
	<p class="hint note">Kept for this browser. On another device, open the group link and log in again.</p>
{:else}
	<div class="intro">
		<h1>Find a raid night that works</h1>
		<p>Everyone enters the jobs they can play and when they are free. The planner finds the times and decides who plays what.</p>
		<p class="start"><a class="button primary" href={resolve('/new')}>Create a group</a> <span class="hint">Joining one? Open the link your leader sent you.</span></p>
	</div>
	<div class="card example" role="group" aria-label="Example">
		<h2>Tuesday 20:00 <span class="hint">example</span></h2>
		<LineupList picks={example.map(([playerId, job]) => ({ playerId, job }))} {names} />
	</div>
{/if}

<style>
	.top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
	.conflicts { display: grid; gap: 8px; }
	.conflicts:has(:global(p)) { margin-bottom: 16px; }
	h2 { margin: 26px 0 12px; }
	ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 14px; }
	a.card { display: flex; gap: 14px; align-items: center; height: 100%; padding: 16px; color: inherit; text-decoration: none; }
	a.card:hover { border-color: var(--edge); }
	.about { min-width: 0; }
	strong { display: block; font-size: 16px; font-weight: 650; overflow-wrap: anywhere; }
	small { display: block; color: var(--muted); font-size: 13px; }
	.note { margin-top: 18px; }
	.intro { display: grid; gap: 14px; max-width: 620px; margin-bottom: 28px; }
	.start { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }
	.example h2 { margin: 0 0 18px; }
	.example .hint { font-weight: 400; }
</style>
