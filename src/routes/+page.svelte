<script lang="ts">
	import { resolve } from '$app/paths';
	import Conflicts from '#lib/components/Conflicts.svelte';
	import LineupList from '#lib/components/LineupList.svelte';
	import WeekStrip from '#lib/components/WeekStrip.svelte';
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
					{#if g.logo}<img src="{resolve('/g/[code]/image/[kind]', { code: g.code, kind: 'logo' })}?v={g.logo}" alt="" width="52" height="52" />
					{:else}<span class="initial" aria-hidden="true">{[...g.name][0]?.toUpperCase()}</span>{/if}
					<span class="about">
						<strong>{g.name}</strong>
						<small>{g.players < g.size ? `${g.players} of ${g.size}` : g.players} players, {g.raids ? `${g.raids} ${g.raids === 1 ? 'raid' : 'raids'} a week` : 'nothing confirmed yet'}</small>
						<small>{g.player ? `You are ${g.player}` : 'You have not added your jobs'}</small>
					</span>
					{#if g.is_leader}<span class="chip">Leader</span>{/if}
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<Conflicts conflicts={data.conflicts} />

{#if data.groups.length}
	<div class="top"><h1>My groups</h1><a class="button primary" href={resolve('/new')}>Create a group</a></div>
	{#if active.length}{@render list(active)}{/if}
	{#if inactive.length}<h2>Inactive</h2><div class="inactive">{@render list(inactive)}</div>{/if}
	<p class="hint note">This list is kept for this browser. On another device, open the group link and log in again.</p>
{:else}
	<div class="intro">
		<div>
			<h1>Find a raid night that works</h1>
			<p>Everyone in your group enters the jobs they can play and when they are free. The planner finds the times and decides who plays what.</p>
			<p><a class="button primary" href={resolve('/new')}>Create a group</a></p>
			<p class="hint">Joining a group? Open the link your leader sent you.</p>
		</div>
		<div class="example" role="group" aria-label="Example">
			<WeekStrip raids={[{ start: 1440 + 1200, kind: 'confirmed' }, { start: 3 * 1440 + 1200, kind: 'suggested' }, { start: 6 * 1440 + 1140, kind: 'optional' }]} />
			<div class="card">
				<h2>Tuesday 20:00 <span class="chip">Example</span></h2>
				<LineupList picks={example.map(([playerId, job]) => ({ playerId, job }))} {names} />
			</div>
		</div>
	</div>
{/if}

<style>
	.top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; margin: 10px 0 18px; }
	h2 { margin: 28px 0 12px; }
	ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr)); gap: 14px; }
	a.card { display: flex; gap: 14px; align-items: center; height: 100%; color: inherit; text-decoration: none; }
	a.card:hover { border-color: var(--accent); }
	img, .initial { width: 52px; height: 52px; border-radius: 10px; object-fit: contain; }
	.initial { flex: none; display: grid; place-items: center; background: var(--tint); color: var(--accent); font: 400 26px/1 Marcellus, Georgia, serif; }
	.about { flex: 1; min-width: 0; }
	.about strong { display: block; font: 400 20px/1.25 Marcellus, Georgia, serif; overflow-wrap: anywhere; }
	small { display: block; color: var(--muted); font-size: 13px; }
	.chip { align-self: start; }
	.inactive { opacity: 0.7; }
	.note { margin-top: 18px; }
	.intro { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 6fr); gap: 48px; align-items: center; padding: 36px 0; }
	.intro h1 { font-size: 44px; }
	.intro > div:first-child { display: grid; gap: 16px; }
	.intro > div:first-child > p:not(.hint) { font-size: 17px; }
	.example { display: grid; gap: 10px; }
	.example h2 { display: flex; justify-content: space-between; align-items: center; margin: 0 0 12px; }
	.example .chip { font-family: system-ui, sans-serif; }
	@media (max-width: 900px) { .intro { grid-template-columns: minmax(0, 1fr); gap: 28px; padding: 12px 0; } .intro h1 { font-size: 34px; } }
</style>
