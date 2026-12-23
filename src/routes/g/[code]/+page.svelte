<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Conflicts from '#lib/components/Conflicts.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import JobIcon from '#lib/components/JobIcon.svelte';
	import LineupList from '#lib/components/LineupList.svelte';
	import WeekStrip from '#lib/components/WeekStrip.svelte';
	import { duration, listNames, zoneName } from '#lib/format.ts';
	import { jobName } from '#lib/jobs.ts';
	import type { Option } from '#lib/planner.ts';
	import { DAYS, describeDate, describeInstant, hhmm, weekMinute } from '#lib/time.ts';

	let { data, form } = $props();
	const code = $derived(data.group.code);
	const names = $derived(Object.fromEntries(data.players.map((p) => [p.id, p.name])) as Record<string, string>);
	let browserZone = $state<string | null>(null);
	onMount(() => (browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone));
	const zone = $derived(data.viewerZone ?? browserZone ?? data.group.timezone);
	const remaining = $derived(Math.max(0, data.group.raids_per_week - data.raids.length));
	const needed = $derived(Math.max(0, data.group.raids_per_week_min - data.raids.length));
	const perWeek = $derived([...new Set([data.group.raids_per_week_min, data.group.raids_per_week])].join('–'));
	const week = $derived([
		...data.raids.map((r) => ({ start: weekMinute(r.instant, zone), kind: 'confirmed' as const })),
		...(data.plan?.suggested ?? []).map((o) => ({ start: weekMinute(o.instant, zone), kind: o.optional ? ('optional' as const) : ('suggested' as const) }))
	]);
	let closed = $state<unknown>(null);
	const toast = $derived(form && form !== closed ? (form.problem ?? form.done) : null);
	const people = (ids: string[]) => listNames(ids.map((id) => names[id] ?? 'someone'));
	let copied = $state(false);
	let starts = $state<Record<string, string>>({});

	const image = (kind: 'logo' | 'picture', version: string) => `${resolve('/g/[code]/image/[kind]', { code, kind })}?v=${version}`;
	const payload = (options: Option[]) =>
		JSON.stringify(options.map((o) => ({ start: Number(starts[o.earliest] ?? o.start), picks: o.picks })));
	function startChoices(o: Option) {
		const list: number[] = [];
		for (let s = o.earliest; s <= o.latest; s += 30) list.push(s);
		return list;
	}
	async function copyLink() {
		await navigator.clipboard.writeText(location.origin + location.pathname);
		copied = true;
		setTimeout(() => (copied = false), 3000);
	}
</script>

<svelte:head><title>{data.group.name} – Raid Planner</title><meta name="robots" content="noindex" /></svelte:head>

{#snippet when(instant: number, start: number, state: string, on = false)}
	<header>
		<div>
			<h2>{describeInstant(instant, zone)}</h2>
			{#if zone !== data.group.timezone}<p class="hint">{DAYS[Math.floor(start / 1440)]} {hhmm(start)} in {zoneName(data.group.timezone)}</p>{/if}
		</div>
		<span class={['chip', { on }]}>{state}</span>
	</header>
{/snippet}

{#snippet details(o: Option)}
	<LineupList picks={o.picks} {names} me={data.playerId} />
	{#if o.broken}<p class="mark">Not the standard DPS split</p>{/if}
	{#if o.duplicates.length}<p class="mark">Two players on {listNames(o.duplicates.map(jobName))}</p>{/if}
	{#if o.missedAlwaysIn}<p class="mark">Leaves out someone marked as always in</p>{/if}
	<div class="bottom">
		<p class="hint">
			{#if o.subs.length}Subs: {people(o.subs)}.{/if}
			{#if o.away.length}Not free: {people(o.away)}.{/if}
			{#if !data.isLeader && o.latest > o.earliest}Could start until {describeInstant(o.instant + (o.latest - o.start) * 60_000, zone).split(' ')[1]}.{/if}
		</p>
		{#if data.isLeader}
			<form method="POST" action="?/confirm" class="actions" use:enhance>
				<input type="hidden" name="raids" value={payload([o])} />
				{#if o.latest > o.earliest}
					<label class="inline">Start
						<select value={String(o.start)} onchange={(e) => (starts[o.earliest] = e.currentTarget.value)}>
							{#each startChoices(o) as s (s)}<option value={String(s)}>{describeInstant(o.instant + (s - o.start) * 60_000, zone).split(' ')[1]}</option>{/each}
						</select>
					</label>
				{/if}
				<button class="primary">Confirm</button>
			</form>
		{/if}
	</div>
{/snippet}

{#snippet iconLink(href: string, label: string, icon: 'calendar' | 'sliders' | 'key')}
	<a class="button outlined icon" {href} aria-label={label} title={label}><Icon name={icon} /></a>
{/snippet}

{#if data.images.picture}<img class="picture" src={image('picture', data.images.picture)} alt="" />{/if}
<div class={['head', { over: data.images.picture && data.images.logo }]}>
	{#if data.images.logo}<img class="logo" src={image('logo', data.images.logo)} alt="" />{/if}
	<div class="title">
		<h1>{data.group.name}</h1>
		<p class="hint">{data.group.size} players, {perWeek}× {duration(data.group.raid_minutes)} a week. Times shown for {zoneName(zone)}.</p>
	</div>
	<div class="actions">
		{#if data.playerId}{@render iconLink(resolve('/g/[code]/me', { code }), 'My jobs and times here', 'calendar')}
		{:else}<a class="button primary" href={resolve('/g/[code]/me', { code })}>Add my jobs and times</a>{/if}
		{@render iconLink(resolve('/g/[code]/manage', { code }), data.isLeader ? 'Manage group' : 'Leader login', data.isLeader ? 'sliders' : 'key')}
		<button class="outlined icon" aria-label="Copy group link" title="Copy group link" onclick={copyLink}><Icon name={copied ? 'check' : 'link'} /></button>
		<span class="copied" role="status">{copied ? 'Link copied' : ''}</span>
		{#if data.group.fflogs_url}<a class="button outlined icon" href={data.group.fflogs_url} target="_blank" rel="noopener noreferrer" aria-label="FFLogs" title="FFLogs"><Icon name="chart" /></a>{/if}
	</div>
</div>
{#if data.group.description}<p class="description">{data.group.description}</p>{/if}

<div class="notices">
	{#if !data.group.active}<p class="notice">This group is inactive. Its data is kept, but no new raid times are suggested.</p>{/if}
	<Conflicts conflicts={data.conflicts} />
</div>
<WeekStrip raids={week} />

<div class="columns">
	<div class="raids">
		{#each data.raids as raid (raid.id)}
			<article class="card confirmed">
				{@render when(raid.instant, raid.start, 'Confirmed', true)}
				<LineupList picks={raid.picks} {names} busy={raid.health.now} me={data.playerId} />
				{#if raid.health.now.length || raid.health.left}<p class="mark">This lineup no longer works. {data.isLeader ? 'Remove it to get new suggestions.' : 'Ask your leader to plan it again.'}</p>{/if}
				{#if raid.health.later}
					<p class="mark">Clocks change: from {describeDate(raid.health.later.instant, zone)}, {people(raid.health.later.players)} will not be free at this time.</p>
				{/if}
				<div class="bottom">
					<p class="hint">Every week, {duration(raid.minutes)}</p>
					{#if data.isLeader}
						<form method="POST" action="?/cancel" use:enhance={({ cancel }) => { if (!confirm('Remove this raid from the schedule?')) cancel(); }}>
							<input type="hidden" name="id" value={raid.id} />
							<button>Remove</button>
						</form>
					{/if}
				</div>
			</article>
		{/each}

		{#if data.plan && remaining}
			{#each data.plan.suggested as o (o.earliest)}
				<article class="card">
					{@render when(o.instant, o.start, o.optional ? 'Optional' : 'Suggested')}
					{@render details(o)}
				</article>
			{/each}
			{#if data.isLeader && data.plan.suggested.length > 1}
				<form method="POST" action="?/confirm" use:enhance>
					<input type="hidden" name="raids" value={payload(data.plan.suggested)} />
					<button class="outlined">Confirm all {data.plan.suggested.length}</button>
				</form>
			{/if}
			{#if data.plan.suggested.length}
				{#if data.plan.suggested.length < needed}<p class="hint">You need {needed} more {needed === 1 ? 'raid' : 'raids'} to reach your minimum, but no other time works for a full party.</p>{/if}
			{:else}
				<div class="empty">
					{#if data.players.length < data.group.size}
						<h2>{data.players.length} of {data.group.size} players have joined</h2>
						<p>{data.group.has_password ? 'Share the group link and the join password to get the rest in.' : data.isLeader ? 'Create invite links under Manage group to get the rest in.' : 'Your leader can create invite links to get the rest in.'}</p>
					{:else if !needed}
						<p>You have reached your minimum of {data.group.raids_per_week_min} a week, and no other time has a standard party.</p>
					{:else}
						<p>There is no time when a full party is free{data.raids.length ? ' besides the raids you already have' : ''}.</p>
					{/if}
				</div>
			{/if}
			{#if needed && data.plan.nearMisses.length && data.players.length >= data.group.size - 3}
				<div class="card">
					<h2>Closest times</h2>
					<ul class="near">
						{#each data.plan.nearMisses as n (n.start)}
							<li><strong>{describeInstant(n.instant, zone)}</strong><span>missing {listNames([...new Set(n.missing)].map((m) => `${n.missing.filter((x) => x === m).length} ${m}`))}{#if n.away.length}. Not free: {people(n.away)}{/if}</span></li>
						{/each}
					</ul>
				</div>
			{/if}
		{/if}

		{#if data.plan?.others.length}
			<h2 class="also">Other times that work</h2>
			{#each data.plan.others as o (o.earliest)}
				<details class="card other">
					<summary>
						<strong>{describeInstant(o.instant, zone)}</strong>
						<span class="icons">{#each o.picks as p (p.playerId)}<JobIcon job={p.job} size={22} label />{/each}</span>
						{#if o.broken || o.duplicates.length || o.missedAlwaysIn}<span class="mark">not ideal</span>{/if}
					</summary>
					<div class="inside">{@render details(o)}</div>
				</details>
			{/each}
		{/if}
	</div>

	<aside class="card">
		<h2>Players</h2>
		<p class="hint">{data.players.length} joined, room for {data.maxPlayers}</p>
		<ul class="players">
			{#each data.players as p (p.id)}
				<li>
					<strong>{p.name}{#if p.id === data.playerId}{" "}<span class="hint">(you)</span>{/if}</strong>
					<span class="icons">{#each p.lockedJob ? [p.lockedJob] : p.jobs as j (j)}<JobIcon job={j} size={24} label />{/each}</span>
					{#if p.lockedJob || p.alwaysIn}<span class="hint">{[p.lockedJob && 'job locked', p.alwaysIn && 'always in'].filter(Boolean).join(', ')}</span>{/if}
				</li>
			{:else}<li class="hint">Nobody has added their jobs yet.</li>{/each}
		</ul>
	</aside>
</div>

<div class="toast-area" role="status">
	{#if toast}<div class="toast"><span>{toast}</span><button onclick={() => (closed = form)}>Close</button></div>{/if}
</div>

<style>
	.picture { width: 100%; height: clamp(140px, 24vw, 280px); object-fit: cover; border-radius: 14px; }
	.head { position: relative; display: flex; flex-wrap: wrap; gap: 14px 18px; align-items: center; margin: 16px 0; }
	.head.over .logo { margin-top: -52px; }
	.logo { width: 92px; height: 92px; object-fit: contain; background: var(--panel); border: 4px solid var(--bg); border-radius: 18px; }
	.title { flex: 1 1 300px; min-width: 0; }
	.title .hint { margin-top: 3px; }
	.icon { padding: 10px; }
	.copied { font-size: 14px; color: var(--muted); }
	/* Stays in the page while empty, so screen readers announce the message. */
	.copied:empty { margin-left: -8px; }
	.description { max-width: 720px; margin-bottom: 16px; white-space: pre-line; }
	.notices { display: grid; gap: 8px; }
	.notices:not(:empty) { margin-bottom: 14px; }
	.columns { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 16px; align-items: start; margin-top: 16px; }
	.raids { display: grid; gap: 14px; }
	article { display: grid; gap: 12px; }
	.confirmed { border-color: var(--accent); }
	article header { display: flex; justify-content: space-between; align-items: start; gap: 12px; }
	.mark { color: var(--warn); font-size: 14px; }
	.bottom { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; }
	.bottom .hint { flex: 1 1 200px; }
	.empty { display: grid; gap: 6px; }
	.empty h2 { color: var(--text); }
	.near { display: grid; margin-top: 8px; }
	.near li { display: flex; flex-wrap: wrap; gap: 2px 14px; padding: 9px 0; }
	.near li + li, .players li + li { border-top: 1px solid var(--line); }
	.near strong { min-width: 130px; }
	.near span { color: var(--muted); }
	.also { margin-top: 12px; }
	.other { padding: 0; }
	.other summary { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 12px 16px; list-style-position: inside; }
	.other summary strong { min-width: 130px; }
	.other summary:hover strong { color: var(--accent); }
	.inside { display: grid; gap: 12px; padding: 0 16px 16px; }
	.icons { display: flex; flex-wrap: wrap; gap: 4px; }
	.players { margin-top: 6px; }
	.players li { display: grid; gap: 5px; padding: 10px 0; }
	.players li:last-child { padding-bottom: 0; }
	.players strong { overflow-wrap: anywhere; }
	.toast-area { position: fixed; left: 50%; bottom: 20px; translate: -50%; z-index: 5; }
	.toast { display: flex; align-items: center; gap: 14px; width: max-content; max-width: calc(100vw - 24px); padding: 10px 12px 10px 18px; background: var(--text); color: var(--bg); border-radius: 12px; }
	.toast button { padding: 4px 11px; background: none; border-color: currentColor; }
	@media (max-width: 900px) { .columns { grid-template-columns: minmax(0, 1fr); } }
	@media (max-width: 640px) { .logo { width: 68px; height: 68px; } .head.over .logo { margin-top: -40px; } }
</style>
