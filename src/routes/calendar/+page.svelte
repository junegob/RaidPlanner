<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import Conflicts from '#lib/components/Conflicts.svelte';
	import GroupLogo from '#lib/components/GroupLogo.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import JobIcon from '#lib/components/JobIcon.svelte';
	import { zoneName } from '#lib/format.ts';
	import { describeDay, hhmm, weekMinute } from '#lib/time.ts';
	let { data } = $props();
	let zone = $state('UTC');
	onMount(() => (zone = Intl.DateTimeFormat().resolvedOptions().timeZone));
	const groups = $derived(new Map(data.groups.map((g) => [g.code, g])));
	const time = (instant: number) => hhmm(weekMinute(instant, zone));
	const note = (d: (typeof data.dates)[number]) =>
		d.state === 'cancelled' ? 'Cancelled' : d.state === 'moved' ? 'Moved' : d.job ? '' : 'You are not in this party';
</script>

<svelte:head><title>Calendar – Raid Planner</title><meta name="robots" content="noindex" /></svelte:head>
<div class="top">
	<div><h1>Calendar</h1><p class="hint">Raids of all your active groups, times in {zoneName(zone)}</p></div>
	{#if data.dates.length}<a class="button icon" href={resolve('/calendar/raids.ics')} download="raids.ics" aria-label="Download for your calendar app" title="Download for your calendar app (next 6 months, does not update itself)"><Icon name="download" /></a>{/if}
</div>
<div class="conflicts"><Conflicts conflicts={data.conflicts} /></div>

{#if data.dates.length}
	<ul class="card">
		{#each data.dates as d (d.key)}
			<li>
				<a href="{resolve('/g/[code]/calendar', { code: d.code })}?date={d.key}">
					<span class={['when', { off: d.state === 'cancelled' }]}><strong>{describeDay(d.instant, zone)}</strong> {time(d.instant)}–{time(d.instant + d.minutes * 60_000)}</span>
					<span class="group"><GroupLogo group={groups.get(d.code) ?? { code: d.code, name: d.group, logo: null }} size={24} /><span>{d.group}</span></span>
					<span class="hint">{#if d.job && d.state !== 'cancelled'}<JobIcon job={d.job} size={24} label />{/if}{note(d)}</span>
				</a>
			</li>
		{/each}
	</ul>
{:else}<p class="hint">No raids are confirmed yet.</p>{/if}

<style>
	.top { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 18px; }
	.conflicts { display: grid; gap: 8px; }
	.conflicts:has(:global(p)) { margin-bottom: 16px; }
	ul { padding: 6px; }
	li + li { border-top: 1px solid var(--line); }
	li a { display: grid; grid-template-columns: 200px minmax(0, 1fr) auto; align-items: center; gap: 4px 16px; min-height: 52px; padding: 8px 14px; border-radius: 8px; color: inherit; text-decoration: none; }
	li a:hover { background: var(--raised); }
	.off { color: var(--muted); text-decoration: line-through; }
	.group, .hint { display: flex; align-items: center; gap: 10px; min-width: 0; }
	.group > span { overflow-wrap: anywhere; }
	@media (max-width: 640px) { li a { grid-template-columns: minmax(0, 1fr) auto; } .group { grid-row: 2; } }
</style>
