<script lang="ts">
	import { ROLES, jobName, jobRole } from '#lib/jobs.ts';
	import type { Pick } from '#lib/planner.ts';
	let { picks, names, busy = [] }: { picks: Pick[]; names: Record<string, string>; busy?: string[] } = $props();
	const order = ROLES.map((r) => r.id);
	const sorted = $derived([...picks].sort((a, b) => order.indexOf(jobRole(a.job)) - order.indexOf(jobRole(b.job))));
</script>

<ul>
	{#each sorted as pick (pick.playerId)}
		<li class={jobRole(pick.job)}>
			<abbr title={jobName(pick.job)}>{pick.job}</abbr>
			<span>{names[pick.playerId] ?? 'Left the group'}{#if busy.includes(pick.playerId)}<strong>, not free</strong>{/if}</span>
		</li>
	{/each}
</ul>

<style>
	ul { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr)); gap: 0.25rem 1rem; }
	li { display: flex; gap: 0.6rem; align-items: baseline; min-width: 0; }
	abbr { color: var(--role); font-weight: 700; min-width: 2.8rem; text-decoration: none; }
	span { overflow-wrap: anywhere; }
	strong { color: var(--warn); font-weight: 600; }
</style>
