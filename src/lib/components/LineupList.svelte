<script lang="ts">
	import JobIcon from './JobIcon.svelte';
	import { ROLES, jobName, jobRole } from '#lib/jobs.ts';
	import type { Pick } from '#lib/planner.ts';
	let { picks, names, busy = [], me = null }: { picks: Pick[]; names: Record<string, string>; busy?: string[]; me?: string | null } = $props();
	const order = ROLES.map((r) => r.id);
	const sorted = $derived([...picks].sort((a, b) => order.indexOf(jobRole(a.job)) - order.indexOf(jobRole(b.job))));
</script>

<div>
	<ul>
		{#each sorted as pick (pick.playerId)}
			<li class={{ me: pick.playerId === me }}>
				<JobIcon job={pick.job} size={36} />
				<span class="who">
					<strong>{names[pick.playerId] ?? 'Left the group'}</strong>
					<span>{jobName(pick.job)}{#if busy.includes(pick.playerId)}<b>, not free</b>{/if}</span>
				</span>
			</li>
		{/each}
	</ul>
</div>

<style>
	div { container-type: inline-size; }
	/* Four across, so tanks and healers are one row and DPS the next. */
	ul { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px 14px; }
	li { display: flex; align-items: center; gap: 10px; min-width: 0; }
	.me strong { color: var(--accent); }
	.who { min-width: 0; line-height: 1.3; }
	strong { display: block; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.who > span { color: var(--muted); font-size: 13px; }
	b { color: var(--warn); font-weight: 600; }
	@container (max-width: 560px) { ul { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
