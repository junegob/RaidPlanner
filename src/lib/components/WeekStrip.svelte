<script lang="ts">
	import { DAYS, hhmm } from '#lib/time.ts';
	/** `start` is the minute of the week in the viewer's zone. */
	let { raids }: { raids: { start: number; kind: 'confirmed' | 'suggested' | 'optional' }[] } = $props();
	const names = { confirmed: 'confirmed', suggested: 'suggested', optional: 'optional' };
	const byDay = $derived(DAYS.map((_, d) => raids.filter((r) => Math.floor(r.start / 1440) === d).sort((a, b) => a.start - b.start)));
</script>

<ol aria-label="Raids this week">
	{#each DAYS as day, d (day)}
		<li class={byDay[d][0]?.kind}>
			<span class="day"><span class="visually-hidden">{day}</span><span aria-hidden="true">{day.slice(0, 3)}</span></span>
			{#each byDay[d] as raid (raid.start)}
				<strong>{hhmm(raid.start)}</strong><small>{names[raid.kind]}</small>
			{:else}<span class="none" aria-hidden="true">–</span><span class="visually-hidden">no raid</span>{/each}
		</li>
	{/each}
</ol>

<style>
	ol { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
	li { display: grid; align-content: start; justify-items: center; gap: 1px; min-height: 78px; padding: 9px 2px; background: var(--panel); border: 1px solid var(--line); border-top: 4px solid var(--line); border-radius: 10px; }
	.day { color: var(--muted); font-size: 13px; }
	strong { font: 400 20px/1.25 Marcellus, Georgia, serif; }
	small { color: var(--muted); font-size: 11px; }
	.none { color: var(--edge); }
	.confirmed { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
	.confirmed .day, .confirmed small { color: inherit; }
	.suggested { background: var(--tint); border-top-color: var(--accent); }
	.optional { border-top-style: dashed; border-top-color: var(--accent); }
	@media (max-width: 640px) { ol { gap: 4px; } strong { font-size: min(14px, 3.4vw); } li { min-height: 60px; }
		/* No room for readable text; the raids below say the same. Still read out by screen readers. */
		small { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
</style>
