<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Conflicts from '#lib/components/Conflicts.svelte';
	import GroupHead from '#lib/components/GroupHead.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import LineupList from '#lib/components/LineupList.svelte';
	import { duration, listNames, zoneName } from '#lib/format.ts';
	import { jobName } from '#lib/jobs.ts';
	import type { Option } from '#lib/planner.ts';
	import { DAYS, describeDate, describeInstant, hhmm } from '#lib/time.ts';

	let { data, form } = $props();
	const code = $derived(data.group.code);
	const names = $derived(Object.fromEntries(data.players.map((p) => [p.id, p.name])) as Record<string, string>);
	let browserZone = $state<string | null>(null);
	onMount(() => (browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone));
	const zone = $derived(data.head.zone ?? browserZone ?? data.group.timezone);
	const remaining = $derived(Math.max(0, data.group.raids_per_week - data.raids.length));
	const needed = $derived(Math.max(0, data.group.raids_per_week_min - data.raids.length));
	const perWeek = $derived([...new Set([data.group.raids_per_week_min, data.group.raids_per_week])].join('–'));
	/** Everything in the list on the left; one of them is open at a time. */
	const rows = $derived([
		...data.raids.map((raid) => ({ key: raid.id, instant: raid.instant, state: 'Confirmed', raid, option: null, other: false, warn: !!raid.health.now.length || !!raid.health.left })),
		...(data.plan && remaining ? data.plan.suggested : []).map((o) => ({ key: `s${o.earliest}`, instant: o.instant, state: o.optional ? 'Optional' : 'Suggested', raid: null, option: o, other: false, warn: false })),
		...(data.plan?.others ?? []).map((o) => ({ key: `o${o.earliest}`, instant: o.instant, state: '', raid: null, option: o, other: true, warn: !!(o.broken || o.duplicates.length || o.missedAlwaysIn) }))
	]);
	let selected = $state<string | null>(null);
	const current = $derived(rows.find((r) => r.key === selected) ?? rows[0]);
	const firstOther = $derived(rows.find((r) => r.other)?.key);
	const people = (ids: string[]) => listNames(ids.map((id) => names[id] ?? 'someone'));
	let starts = $state<Record<string, string>>({});

	const payload = (options: Option[]) =>
		JSON.stringify(options.map((o) => ({ start: Number(starts[o.earliest] ?? o.start), picks: o.picks })));
	function startChoices(o: Option) {
		const list: number[] = [];
		for (let s = o.earliest; s <= o.latest; s += 30) list.push(s);
		return list;
	}
</script>

<svelte:head><title>{data.group.name} – Raid Planner</title><meta name="robots" content="noindex" /></svelte:head>
{#snippet heading(instant: number, start: number, text: string)}
	<div>
		<h2>{describeInstant(instant, zone)}</h2>
		<p class="hint">{text}{#if zone !== data.group.timezone}. {DAYS[Math.floor(start / 1440)]} {hhmm(start)} in {zoneName(data.group.timezone)}{/if}</p>
	</div>
{/snippet}

<GroupHead group={data.group} head={data.head} isLeader={data.isLeader} isPlayer={!!data.playerId} tab="raids" {form} about="{perWeek}× {duration(data.group.raid_minutes)} a week, times in {zoneName(zone)}" />

<div class="notices">
	{#if !data.group.active}<p class="notice">This group is inactive, so no new raid times are suggested.</p>{/if}
	{#if data.pinned}<a class="notice pinned" href={resolve('/g/[code]/notices', { code })}>{data.pinned}</a>{/if}
	<Conflicts conflicts={data.conflicts} />
</div>

{#if current}
	<div class="split" style:--rows={rows.length + (firstOther ? 1 : 0)}>
		{#each rows as row (row.key)}
			{#if row.key === firstOther}<h3 class="also">Other times that work</h3>{/if}
			<button class="time" aria-current={row === current ? 'true' : undefined} onclick={() => (selected = row.key)}>
				<span>{describeInstant(row.instant, zone)}</span>
				<small class={{ on: row.raid, mark: row.warn }}>{row.warn ? (row.raid ? 'Needs a change' : 'Not ideal') : row.state}</small>
			</button>
			{#if row === current}
				<article class="card">
					{#if row.raid}
						{const raid = $derived(row.raid)}
						<header>
							{@render heading(raid.instant, raid.start, `Every week, ${duration(raid.minutes)}`)}
							{#if data.can.lineup}
								<form method="POST" action="?/cancel" use:enhance={({ cancel }) => { if (!confirm('Remove this raid from the schedule?')) cancel(); }}>
									<input type="hidden" name="id" value={raid.id} />
									<IconButton class="danger" icon="bin" label="Remove raid" />
								</form>
							{/if}
						</header>
						<LineupList picks={raid.picks} {names} busy={raid.health.now} me={data.playerId} />
						{#if row.warn}<p class="mark">This lineup no longer works. {data.can.lineup ? 'Remove it to get new suggestions.' : 'Ask your leader to plan it again.'}</p>{/if}
						{#if raid.health.later}
							<p class="mark">Clocks change: from {describeDate(raid.health.later.instant, zone)}, {people(raid.health.later.players)} will not be free at this time.</p>
						{/if}
					{:else if row.option}
						{const o = $derived(row.option)}
						<header>
							{@render heading(o.instant, o.start, o.optional ? `Optional, on top of your minimum of ${data.group.raids_per_week_min} a week` : duration(data.group.raid_minutes))}
							{#if data.can.lineup}
								<form method="POST" action="?/confirm" class="actions" use:enhance>
									<input type="hidden" name="raids" value={payload([o])} />
									{#if o.latest > o.earliest}
										<label class="inline">Start
											<select value={starts[o.earliest] ?? String(o.start)} onchange={(e) => (starts[o.earliest] = e.currentTarget.value)}>
												{#each startChoices(o) as s (s)}<option value={String(s)}>{describeInstant(o.instant + (s - o.start) * 60_000, zone).split(' ')[1]}</option>{/each}
											</select>
										</label>
									{/if}
									<button class="primary">Confirm</button>
								</form>
							{/if}
						</header>
						<LineupList picks={o.picks} {names} me={data.playerId} />
						{#if row.warn}
							<p class="mark">{[o.broken && 'Not the standard DPS split', o.duplicates.length && `Two players on ${listNames(o.duplicates.map(jobName))}`, o.missedAlwaysIn && 'Leaves out someone marked as always in'].filter(Boolean).join('. ')}.</p>
						{/if}
						{#if o.subs.length || o.away.length || (!data.can.lineup && o.latest > o.earliest)}
							<p class="hint">
								{#if o.subs.length}Subs: {people(o.subs)}.{/if}
								{#if o.away.length}Not free: {people(o.away)}.{/if}
								{#if !data.can.lineup && o.latest > o.earliest}Could start until {describeInstant(o.instant + (o.latest - o.start) * 60_000, zone).split(' ')[1]}.{/if}
							</p>
						{/if}
					{/if}
				</article>
			{/if}
		{/each}
	</div>
{/if}

{#if data.plan && remaining}
	{#if data.can.lineup && data.plan.suggested.length > 1}
		<form method="POST" action="?/confirm" class="all" use:enhance>
			<input type="hidden" name="raids" value={payload(data.plan.suggested)} />
			<button>Confirm all {data.plan.suggested.length}</button>
		</form>
	{/if}
	{#if data.plan.suggested.length}
		{#if data.plan.suggested.length < needed}<p class="hint all">You need {needed} more {needed === 1 ? 'raid' : 'raids'} to reach your minimum, but no other time works for a full party.</p>{/if}
	{:else}
		<div class="card waiting">
			{#if data.players.length < data.group.size}
				<h2>{data.players.length} of {data.group.size} players have joined</h2>
				<div class="bar" aria-hidden="true"><i style:width="{(100 * data.players.length) / data.group.size}%"></i></div>
				<p class="hint">{data.group.has_password ? 'Share the group link and the join password to get the rest in.' : data.isLeader ? 'Create invite links under Manage group to get the rest in.' : 'Your leader can create invite links to get the rest in.'}</p>
			{:else if !needed}
				<p>You have reached your minimum of {data.group.raids_per_week_min} a week, and no other time has a standard party.</p>
			{:else}
				<p>There is no time when a full party is free{data.raids.length ? ' besides the raids you already have' : ''}.</p>
			{/if}
			{#if needed && data.plan.nearMisses.length && data.players.length >= data.group.size - 3}
				<h3>Closest times</h3>
				<ul class="near">
					{#each data.plan.nearMisses as n (n.start)}
						<li><strong>{describeInstant(n.instant, zone)}</strong><span>missing {listNames([...new Set(n.missing)].map((m) => `${n.missing.filter((x) => x === m).length} ${m}`))}{#if n.away.length}. Not free: {people(n.away)}{/if}</span></li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
{/if}

<style>
	.pinned { display: block; white-space: pre-line; color: inherit; text-decoration: none; }
	.notices { display: grid; gap: 8px; }
	.notices:has(:global(.notice)) { margin-bottom: 18px; }
	/* The open time follows its button in the page, so on phones it opens right below it. */
	.split { display: grid; grid-template-columns: 270px minmax(0, 1fr); grid-template-rows: repeat(var(--rows), auto) 1fr; gap: 4px 20px; margin-top: 16px; }
	.split > * { grid-column: 1; }
	.split > article { grid-column: 2; grid-row: 1 / span calc(var(--rows) + 1); align-self: start; display: grid; gap: 20px; }
	.time { display: flex; justify-content: space-between; gap: 12px; min-height: 48px; padding: 8px 14px; background: none; text-align: left; }
	.time:hover:not(:disabled) { background: var(--raised); border-color: transparent; }
	.time[aria-current], .time[aria-current]:hover:not(:disabled) { background: var(--panel); border-color: var(--accent); }
	.time small { font-size: 13px; font-weight: 400; color: var(--muted); }
	.time .on { color: var(--accent); font-weight: 600; }
	.time .mark, .mark { color: var(--warn); }
	.also { margin: 14px 14px 4px; color: var(--muted); font-size: 13px; }
	article header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: start; gap: 12px; }
	.all { margin-top: 14px; }
	.waiting { display: grid; gap: 12px; margin-top: 16px; }
	.near li { display: flex; flex-wrap: wrap; gap: 2px 14px; padding: 9px 0; }
	.near li + li { border-top: 1px solid var(--line); }
	.near strong { min-width: 130px; }
	.near span { color: var(--muted); }
	@media (max-width: 960px) {
		.split { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; }
		.split > article { grid-column: 1; grid-row: auto; margin-bottom: 8px; }
		.time { background: var(--panel); border-color: var(--line); }
	}
</style>
