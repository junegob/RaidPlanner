<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import GroupHead from '#lib/components/GroupHead.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import JobIcon from '#lib/components/JobIcon.svelte';
	import { whoGets } from '#lib/loot.ts';
	import { jobName } from '#lib/jobs.ts';
	let { data, form } = $props();
	const icons = import.meta.glob<string>('../../../../lib/greed-sheet/icons/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
	const GREED_SHEET = '/raid-tools/greed-sheet/';

	const me = $derived(data.players.find((p) => p.id === data.playerId));
	const login = $derived(`${resolve('/account')}?to=${encodeURIComponent(resolve('/g/[code]/gear', { code: data.group.code }))}`);
	const known = $derived(data.players.filter((p) => p.gear).length);
	const nobody = $derived(known === data.players.length ? 'Nobody' : 'Nobody who shares their gear');
	const fights = $derived(
		data.fights.map((f) => {
			const drops = f.drops.map((d) => {
				const [first, ...then] = whoGets(d.id, data.players, data.rule);
				return { ...d, first, then };
			});
			return { name: f.name, wanted: drops.filter((d) => d.first), free: drops.filter((d) => !d.first) };
		})
	);
	const state = (p: (typeof data.players)[number]) => (p.gear ? `${p.gear.done} of ${p.gear.total}` : p.shares ? `No ${jobName(p.job)} set in Greed Sheet` : 'Not shared');
	const list = new Intl.ListFormat('en');
</script>

<svelte:head><title>Gear – {data.group.name}</title><meta name="robots" content="noindex" /></svelte:head>
<GroupHead group={data.group} head={data.head} isLeader={data.isLeader} isPlayer={!!data.playerId} tab="gear" {form} about="Who gets what in {data.tier}" />

<div class="page">
	{#if me}
		<div class={['notice', 'mine', { on: me.shares }]}>
			{#if me.shares}
				<span>{me.gear ? 'Tick off what you get in Greed Sheet. This page follows.' : `Choose your ${jobName(me.job)} set in Greed Sheet.`}</span>
				<a class="button" href={GREED_SHEET} data-sveltekit-reload>Open Greed Sheet</a>
				<form method="POST" action="?/share" use:enhance><button class="quiet" name="on" value="no">Stop sharing</button></form>
			{:else if data.signedIn}
				<span>Show the group what you still need as {jobName(me.job)}. It stays up to date with your Greed Sheet.</span>
				<form method="POST" action="?/share" use:enhance><button class="primary" name="on" value="yes">Share my gear</button></form>
			{:else}
				<span>Log in to share what you still need from your Greed Sheet.</span>
				<a class="button primary" href={login}>Log in</a>
			{/if}
		</div>
	{/if}

	{#if known}
		<div class="fights">
			{#each fights as f (f.name)}
				<section class="card">
					<h2>{f.name}</h2>
					<ul>
						{#each f.wanted as d (d.id)}
							<li>
								<img src={icons[`../../../../lib/greed-sheet/icons/${d.icon}.webp`]} width="40" height="40" alt="" />
								<div>
									<strong>{d.name}</strong>
									<span class="who"><JobIcon job={d.first.job} size={20} /> {d.first.name}{#if !d.first.now}{' '}<small>for later</small>{/if}</span>
									{#if d.then.length}<small>then {d.then.map((p) => p.name).join(', ')}</small>{/if}
								</div>
							</li>
						{/each}
					</ul>
					{#if f.free.length}<p class="hint">{f.wanted.length ? `${nobody} needs ${list.format(f.free.map((d) => d.name.toLowerCase()))}.` : `${nobody} needs anything here.`}</p>{/if}
				</section>
			{/each}
		</div>
	{/if}

	<section class="card">
		<div class="bar-head">
			<div>
				<h2>{data.rule === 'even' ? 'Equal share' : 'Loot order'}</h2>
				<p class="hint">{data.rule === 'even' ? 'Whoever has the fewest raid pieces and upgrades comes first.' : 'The leader decides who comes first.'}</p>
			</div>
			{#if data.isLeader}
				<form method="POST" action="?/rule" class="segments" aria-label="Who comes first" use:enhance>
					<button name="rule" value="even" aria-pressed={data.rule === 'even'}>Equal share</button>
					<button name="rule" value="order" aria-pressed={data.rule === 'order'}>My order</button>
				</form>
			{/if}
		</div>
		<ol>
			{#each data.players as p, i (p.id)}
				<li>
					{#if data.rule === 'order'}<span class="rank">{i + 1}</span>{/if}
					<JobIcon job={p.job} size={28} label />
					<strong>{p.name}</strong>
					{#if p.gear}<progress max={p.gear.total || 1} value={p.gear.done} aria-label="Gear of {p.name}"></progress>{/if}
					<span class="hint">{state(p)}</span>
					{#if data.isLeader && data.rule === 'order'}
						<form method="POST" action="?/move" use:enhance>
							<input type="hidden" name="id" value={p.id} />
							<IconButton class="quiet" icon="up" name="to" value="up" disabled={i === 0} label="Move {p.name} up" />
							<IconButton class="quiet" icon="down" name="to" value="down" disabled={i === data.players.length - 1} label="Move {p.name} down" />
						</form>
					{/if}
				</li>
			{:else}<li class="hint">Nobody has added their jobs yet.</li>{/each}
		</ol>
	</section>
</div>

<style>
	.page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
	.mine { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
	.mine > span { flex: 1 1 260px; }
	.fights { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
	.fights .card { padding: 16px; }
	.fights li { display: flex; gap: 12px; padding: 10px 0; }
	.fights li img { border-radius: 6px; }
	.fights li > div { min-width: 0; }
	.fights strong { display: block; font-weight: 600; }
	.who { display: flex; align-items: center; gap: 6px; overflow-wrap: anywhere; }
	small { color: var(--muted); font-size: 13px; }
	.who small { white-space: nowrap; }
	.fights .hint { margin-top: 6px; }
	.bar-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 20px; margin-bottom: 8px; }
	ol li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; min-height: 52px; padding: 6px 0; }
	ol li + li { border-top: 1px solid var(--line); }
	ol strong { flex: 1 1 120px; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
	ol form { display: flex; }
	.rank { min-width: 16px; color: var(--muted); }
	progress { appearance: none; width: 160px; height: 10px; border: 0; background: var(--raised); }
	progress::-webkit-progress-bar { background: var(--raised); }
	progress::-webkit-progress-value { background: var(--accent); }
	progress::-moz-progress-bar { background: var(--accent); }
	@media (max-width: 1180px) { .fights { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
	@media (max-width: 560px) { .fights { grid-template-columns: minmax(0, 1fr); } progress { width: 72px; } }
</style>
