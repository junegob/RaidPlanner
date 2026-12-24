<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import GroupHead from '#lib/components/GroupHead.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LineupList from '#lib/components/LineupList.svelte';
	import { zoneName } from '#lib/format.ts';
	import { DAYS, describeDate, describeDay, hhmm, localInput, weekMinute } from '#lib/time.ts';

	let { data, form } = $props();
	const code = $derived(data.group.code);
	const names = $derived(Object.fromEntries(data.players.map((p) => [p.id, p.name])) as Record<string, string>);
	let browserZone = $state<string | null>(null);
	onMount(() => (browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone));
	const zone = $derived(data.head.zone ?? browserZone ?? data.group.timezone);
	const time = (instant: number) => hhmm(weekMinute(instant, zone));

	let selected = $state<string | null>(page.url.searchParams.get('date'));
	const current = $derived(data.dates.find((d) => d.key === selected) ?? data.dates[0]);
	let moving = $state<string | null>(null);

	type RaidDay = (typeof data.dates)[number];
	const label = (d: RaidDay) => ({ planned: '', moved: 'Moved', cancelled: 'Cancelled' })[d.state];
</script>

<svelte:head><title>Calendar – {data.group.name}</title><meta name="robots" content="noindex" /></svelte:head>
<GroupHead group={data.group} head={data.head} isLeader={data.isLeader} isPlayer={!!data.playerId} tab="calendar" {form} about="The next 8 weeks, times in {zoneName(zone)}" />

{#snippet about(d: RaidDay)}<input type="hidden" name="raid" value={d.raid} /><input type="hidden" name="week" value={d.week} />{/snippet}

{#if !data.group.active}<p class="notice paused">This group is inactive, so these raids do not count as conflicts and are not in your own calendar.</p>{/if}
{#if current}
	<div class="split" style:--rows={data.dates.length}>
		{#each data.dates as d (d.key)}
			<button class="time" aria-current={d === current ? 'true' : undefined} onclick={() => ((selected = d.key), (moving = null))}>
				<span class={{ off: d.state === 'cancelled' }}>{describeDay(d.instant, zone)} {time(d.instant)}</span>
				<small>{label(d)}</small>
			</button>
			{#if d === current}
				<article class="card">
					<header>
						<div>
							<h2>{DAYS[Math.floor(weekMinute(d.instant, zone) / 1440)]} {describeDate(d.instant, zone)}</h2>
							<p class="hint">{time(d.instant)}–{time(d.instant + d.minutes * 60_000)}{#if d.state === 'moved'}. Moved from {describeDay(d.planned, zone)} {time(d.planned)}{:else if d.state === 'cancelled'}. Cancelled, no raid on this date{/if}</p>
						</div>
					</header>
					{#if d.state !== 'cancelled'}
						<LineupList picks={d.picks} {names} busy={d.busy} me={data.playerId} />
					{/if}
					{#if data.can.calendar}
						<div class="actions tools">
							{#if d.state !== 'cancelled'}
								<button type="button" aria-expanded={moving === d.key} onclick={() => (moving = moving === d.key ? null : d.key)}>Move this date</button>
								<form method="POST" action="?/cancel" use:enhance={({ cancel }) => { if (!confirm('Cancel the raid on this date? The weekly raid stays.')) cancel(); }}>{@render about(d)}<button class="danger">Cancel this date</button></form>
							{/if}
							{#if d.state !== 'planned'}<form method="POST" action="?/restore" use:enhance>{@render about(d)}<button>Undo, back to {describeDay(d.planned, zone)} {time(d.planned)}</button></form>{/if}
						</div>
						{#if moving === d.key}
							<form method="POST" action="?/move" class="actions" use:enhance={() => async ({ result, update }) => { await update({ reset: false }); if (result.type === 'success') moving = null; }}>
								{@render about(d)}<input type="hidden" name="zone" value={zone} />
								<label>New start <span>Up to {data.moveDays} days away, in {zoneName(zone)} time</span><input type="datetime-local" name="to" step="900" required value={localInput(d.instant, zone)} /></label>
								<button class="primary">Move</button>
							</form>
						{/if}
					{/if}
				</article>
			{/if}
		{/each}
	</div>
	<p class="file"><a class="button icon" href={resolve('/g/[code]/calendar/raids.ics', { code })} download="raids.ics" aria-label="Download for your calendar app" title="Download for your calendar app"><Icon name="download" /></a><span class="hint">For Google, Apple or Outlook: the next 6 months. The file does not update itself, so download it again after changes.</span></p>
{:else}<p class="hint">No raids are confirmed yet. Confirmed raids appear here on their real dates.</p>{/if}

<style>
	.paused { margin-bottom: 16px; }
	.split { display: grid; grid-template-columns: 270px minmax(0, 1fr); grid-template-rows: repeat(var(--rows), auto) 1fr; gap: 4px 20px; }
	.split > * { grid-column: 1; }
	.split > article { grid-column: 2; grid-row: 1 / span calc(var(--rows) + 1); align-self: start; display: grid; gap: 20px; }
	.time { display: flex; justify-content: space-between; gap: 12px; min-height: 48px; padding: 8px 14px; background: none; text-align: left; }
	.time:hover:not(:disabled) { background: var(--raised); border-color: transparent; }
	.time[aria-current], .time[aria-current]:hover:not(:disabled) { background: var(--panel); border-color: var(--accent); }
	.time small { font-size: 13px; font-weight: 400; color: var(--muted); }
	.off { color: var(--muted); text-decoration: line-through; }
	article header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: start; gap: 12px; }
	.tools { padding-top: 16px; border-top: 1px solid var(--line); }
	form.actions { align-items: end; }
	.file { display: flex; align-items: center; gap: 12px; margin-top: 18px; }
	@media (max-width: 960px) {
		.split { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; }
		.split > article { grid-column: 1; grid-row: auto; margin-bottom: 8px; }
		.time { background: var(--panel); border-color: var(--line); }
	}
</style>
