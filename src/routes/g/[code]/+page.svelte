<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Conflicts from '#lib/components/Conflicts.svelte';
	import LineupList from '#lib/components/LineupList.svelte';
	import { duration, listNames, zoneName } from '#lib/format.ts';
	import { jobName, jobRole } from '#lib/jobs.ts';
	import type { Option } from '#lib/planner.ts';
	import { DAYS, describeDate, describeInstant, hhmm } from '#lib/time.ts';

	let { data, form } = $props();
	const code = $derived(data.group.code);
	const names = $derived(Object.fromEntries(data.players.map((p) => [p.id, p.name])) as Record<string, string>);
	let browserZone = $state<string | null>(null);
	onMount(() => (browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone));
	const zone = $derived(data.viewerZone ?? browserZone ?? data.group.timezone);
	const remaining = $derived(Math.max(0, data.group.raids_per_week - data.raids.length));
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
	}
</script>

<svelte:head><title>{data.group.name} – Raid Planner</title><meta name="robots" content="noindex" /></svelte:head>

{#snippet when(instant: number, start: number)}
	<h3>{describeInstant(instant, zone)}</h3>
	{#if zone !== data.group.timezone}
		<p class="hint">{DAYS[Math.floor(start / 1440)]} {hhmm(start)} in {zoneName(data.group.timezone)}</p>
	{/if}
{/snippet}

{#snippet option(o: Option)}
	<li class="card">
		{@render when(o.instant, o.start)}
		<LineupList picks={o.picks} {names} />
		{#if o.broken}<p class="mark">Not the standard DPS split</p>{/if}
		{#if o.duplicates.length}<p class="mark">Two players on {listNames(o.duplicates.map(jobName))}</p>{/if}
		{#if o.missedAlwaysIn}<p class="mark">Leaves out someone marked as always in</p>{/if}
		{#if o.subs.length}<p>Subs: {people(o.subs)}</p>{/if}
		{#if o.away.length}<p class="hint">Not free: {people(o.away)}</p>{/if}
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
				<button>Confirm</button>
			</form>
		{:else if o.latest > o.earliest}
			<p class="hint">Could start until {describeInstant(o.instant + (o.latest - o.start) * 60_000, zone).split(' ')[1]}</p>
		{/if}
	</li>
{/snippet}

{#if data.images.picture}<img class="picture" src={image('picture', data.images.picture)} alt="" />{/if}
<div class="head">
	{#if data.images.logo}<img class="logo" src={image('logo', data.images.logo)} alt="" />{/if}
	<div>
		<h1>{data.group.name}</h1>
		<p class="hint">{data.group.size} players, {data.group.raids_per_week}× {duration(data.group.raid_minutes)} a week. Times shown for {zoneName(zone)}.</p>
	</div>
</div>
{#if data.group.description}<p class="description">{data.group.description}</p>{/if}
<div class="actions">
	<a class={['button', { quiet: data.playerId }]} href={resolve('/g/[code]/me', { code })}>{data.playerId ? 'My jobs and times here' : 'Add my jobs and times'}</a>
	<a class="button quiet" href={resolve('/g/[code]/manage', { code })}>{data.isLeader ? 'Manage group' : 'Leader login'}</a>
	<button class="quiet" onclick={copyLink}>{copied ? 'Link copied' : 'Copy group link'}</button>
	{#if data.group.fflogs_url}<a class="button quiet" href={data.group.fflogs_url} target="_blank" rel="noopener noreferrer">FFLogs</a>{/if}
</div>

<div class="messages" aria-live="polite">
	{#if form?.problem}<p class="notice error">{form.problem}</p>{/if}
	{#if form?.done}<p class="notice">{form.done}</p>{/if}
</div>
{#if !data.group.active}<p class="notice">This group is inactive. Its data is kept, but no new raid times are suggested.</p>{/if}
<Conflicts conflicts={data.conflicts} />

{#if data.raids.length}
	<section>
		<h2>Raid schedule</h2>
		<ul class="cards">
			{#each data.raids as raid (raid.id)}
				<li class="card confirmed">
					{@render when(raid.instant, raid.start)}
					<p class="hint">Every week, {duration(raid.minutes)}</p>
					<LineupList picks={raid.picks} {names} busy={raid.health.now} />
					{#if raid.health.now.length || raid.health.left}<p class="mark">This lineup no longer works. {data.isLeader ? 'Remove it to get new suggestions.' : 'Ask your leader to plan it again.'}</p>{/if}
					{#if raid.health.later}
						<p class="mark">Clocks change: from {describeDate(raid.health.later.instant, zone)}, {people(raid.health.later.players)} will not be free at this time.</p>
					{/if}
					{#if data.isLeader}
						<form method="POST" action="?/cancel" use:enhance={({ cancel }) => { if (!confirm('Remove this raid from the schedule?')) cancel(); }}>
							<input type="hidden" name="id" value={raid.id} />
							<button class="quiet">Remove</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if data.plan && remaining}
	<section>
		<h2>{data.raids.length ? 'Suggested next' : 'Suggested raids'}</h2>
		{#if data.plan.suggested.length}
			<ul class="cards">{#each data.plan.suggested as o (o.earliest)}{@render option(o)}{/each}</ul>
			{#if data.isLeader && data.plan.suggested.length > 1}
				<form method="POST" action="?/confirm" class="all" use:enhance>
					<input type="hidden" name="raids" value={payload(data.plan.suggested)} />
					<button>Confirm all {data.plan.suggested.length}</button>
				</form>
			{/if}
			{#if data.plan.suggested.length < remaining}<p class="hint">You wanted {remaining} more {remaining === 1 ? 'raid' : 'raids'}, but no other time works for a full party.</p>{/if}
		{:else if data.players.length < data.group.size}
			<p>{data.players.length} of {data.group.size} players have joined. Share the group link and the join password to get the rest in.</p>
		{:else}
			<p>There is no time when a full party is free{data.raids.length ? ' besides the raids you already have' : ''}.</p>
		{/if}
		{#if data.plan.nearMisses.length && data.players.length >= data.group.size - 3}
			<h3 class="closest">Closest times</h3>
			<ul class="near">
				{#each data.plan.nearMisses as n (n.start)}
					<li><strong>{describeInstant(n.instant, zone)}</strong>, missing {listNames([...new Set(n.missing)].map((m) => `${n.missing.filter((x) => x === m).length} ${m}`))}{#if n.away.length}. Not free: {people(n.away)}{/if}</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}

{#if data.plan?.others.length}
	<section>
		<h2>Other times that work</h2>
		<ul class="cards">{#each data.plan.others as o (o.earliest)}{@render option(o)}{/each}</ul>
	</section>
{/if}

<section>
	<h2>Players ({data.players.length} of up to {data.maxPlayers})</h2>
	{#if data.players.length}
		<ul class="players">
			{#each data.players as p (p.id)}
				<li>
					<strong>{p.name}</strong>
					<span class="jobs">{#each p.lockedJob ? [p.lockedJob] : p.jobs as j (j)}<abbr class={jobRole(j)} title={jobName(j)}>{j}</abbr>{/each}</span>
					{#if p.lockedJob || p.alwaysIn}<span class="hint">{[p.lockedJob && 'job locked', p.alwaysIn && 'always in'].filter(Boolean).join(', ')}</span>{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="hint">Nobody has added their jobs yet.</p>
	{/if}
</section>

<style>
	.picture { display: block; width: 100%; max-height: 20rem; object-fit: cover; border-radius: 6px; margin-bottom: 1.25rem; }
	.head { display: flex; gap: 1rem; align-items: center; }
	.logo { width: 5rem; height: 5rem; object-fit: contain; border-radius: 6px; }
	.description { white-space: pre-line; max-width: 42rem; margin: 0.5rem 0 1rem; }
	.messages { margin-top: 1.25rem; }
	.cards { list-style: none; display: grid; gap: 0.9rem; }
	.cards .card { display: grid; gap: 0.6rem; }
	.confirmed { border: 2px solid var(--accent); }
	.mark { color: var(--warn); }
	.inline { display: inline-flex; gap: 0.5rem; align-items: center; }
	.inline select { width: auto; margin: 0; }
	.cards .hint { margin: 0; }
	.all { margin-top: 0.9rem; }
	.closest { margin-top: 1.25rem; }
	.near { margin: 0.4rem 0 0 1.2rem; display: grid; gap: 0.3rem; }
	.players { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr)); gap: 0.8rem 1.5rem; }
	.players strong { display: block; overflow-wrap: anywhere; }
	.jobs { display: flex; flex-wrap: wrap; gap: 0 0.6rem; }
	.jobs abbr { color: var(--role); text-decoration: none; font-weight: 600; }
</style>
