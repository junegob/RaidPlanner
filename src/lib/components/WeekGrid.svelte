<script lang="ts">
	import { onMount } from 'svelte';
	import { DAYS, SLOTS, SLOTS_PER_DAY, hhmm } from '#lib/time.ts';

	let { free = $bindable() }: { free: string } = $props();
	let painting = $state<'0' | '1' | null>(null);
	let scroller: HTMLElement;
	let days = $state(DAYS.map(() => false));
	let from = $state('19:00');
	let to = $state('23:00');
	let message = $state('');
	let focused = $state(19 * 2);

	const times = Array.from({ length: SLOTS_PER_DAY }, (_, i) => hhmm(i * 30));
	const at = (day: number, row: number) => day * SLOTS_PER_DAY + row;
	const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
	const total = $derived([...free].filter((c) => c === '1').length / 2);

	onMount(() => {
		// Raids are mostly in the evening; start there.
		const first = [...Array(SLOTS_PER_DAY).keys()].find((r) => DAYS.some((_, d) => free[d * SLOTS_PER_DAY + r] === '1')) ?? 34;
		const row = scroller.querySelector<HTMLElement>(`tr[data-row="${Math.min(first, 34)}"]`);
		if (row) scroller.scrollTop = row.offsetTop - 40;
	});

	function set(slot: number, value: string) {
		if (free[slot] !== value) free = free.slice(0, slot) + value + free.slice(slot + 1);
	}
	function range(value: '0' | '1') {
		if (!days.includes(true)) return void (message = 'Choose one or more days first.');
		const start = minutes(from) / 30;
		let end = minutes(to) / 30;
		if (end <= start) end += SLOTS_PER_DAY;
		const slots = [...free];
		days.forEach((on, d) => {
			if (on) for (let s = start; s < end; s++) slots[(d * SLOTS_PER_DAY + s) % SLOTS] = value;
		});
		free = slots.join('');
		message = `${value === '1' ? 'Added' : 'Removed'} ${from}–${to} on ${DAYS.filter((_, d) => days[d]).join(', ')}.`;
	}
	function key(e: KeyboardEvent, slot: number) {
		const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -SLOTS_PER_DAY, ArrowRight: SLOTS_PER_DAY }[e.key];
		if (!step) return;
		e.preventDefault();
		focused = (slot + step + SLOTS) % SLOTS;
		scroller.querySelector<HTMLElement>(`[data-slot="${focused}"]`)?.focus();
	}
</script>

<svelte:window onpointerup={() => (painting = null)} />
<input type="hidden" name="free" value={free} />

<div class="quick">
	<div class="days" role="group" aria-label="Days">
		{#each DAYS as day, d (day)}
			<button type="button" class="small" aria-pressed={days[d]} aria-label={day} onclick={() => (days[d] = !days[d])}>{day.slice(0, 3)}</button>
		{/each}
	</div>
	<label>From <select bind:value={from}>{#each times as t (t)}<option>{t}</option>{/each}</select></label>
	<label>to <select bind:value={to}>{#each times as t (t)}<option>{t}</option>{/each}</select></label>
	<button type="button" onclick={() => range('1')}>Add time</button>
	<button type="button" class="quiet" onclick={() => range('0')}>Remove</button>
</div>
<p class="hint" aria-live="polite">{message || 'Or click and drag in the grid. An end time before the start means the next day.'}</p>

<div class="scroller" bind:this={scroller}>
	<table>
		<thead>
			<tr><th><span class="visually-hidden">Time</span></th>{#each DAYS as day (day)}<th scope="col">{day.slice(0, 3)}</th>{/each}</tr>
		</thead>
		<tbody>
			{#each times as time, r (time)}
				<tr data-row={r} class={{ hour: r % 2 === 0 }}>
					<th scope="row">{r % 2 === 0 ? time : ''}</th>
					{#each DAYS as day, d (day)}
						<td>
							<button
								type="button"
								role="checkbox"
								aria-checked={free[at(d, r)] === '1'}
								aria-label="{day} {time}"
								data-slot={at(d, r)}
								tabindex={at(d, r) === focused ? 0 : -1}
								onfocus={() => (focused = at(d, r))}
								onkeydown={(e) => key(e, at(d, r))}
								onpointerdown={(e) => {
									if (e.pointerType !== 'mouse' || e.button !== 0) return;
									painting = free[at(d, r)] === '1' ? '0' : '1';
									set(at(d, r), painting);
								}}
								onpointerenter={() => painting && set(at(d, r), painting)}
								onclick={(e) => {
									// The mouse is handled above; this is for touch and the keyboard.
									if (e.detail === 0 || (e as unknown as PointerEvent).pointerType !== 'mouse') set(at(d, r), free[at(d, r)] === '1' ? '0' : '1');
								}}
							></button>
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
<p class="hint">{total} {total === 1 ? 'hour' : 'hours'} a week</p>

<style>
	.quick { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem; }
	.quick label { display: inline-flex; align-items: center; gap: 0.4rem; margin: 0; }
	.quick select { width: auto; }
	.days { display: flex; flex-wrap: wrap; gap: 0.25rem; }
	.scroller { position: relative; max-height: 24rem; overflow-y: auto; border: 2px solid var(--line); border-radius: 6px; }
	table { width: 100%; border-collapse: collapse; table-layout: fixed; user-select: none; }
	thead th { position: sticky; top: 0; z-index: 1; background: var(--panel); padding: 0.4rem 0; font-size: 0.95rem; }
	th:first-child { width: 3.4rem; }
	tbody th { font-size: 0.85rem; font-weight: 400; color: var(--muted); text-align: right; padding-right: 0.5rem; vertical-align: top; }
	td { padding: 0; border-left: 1px solid var(--line); }
	.hour td { border-top: 1px solid var(--line); }
	td button { display: block; width: 100%; height: 1.35rem; padding: 0; border: 0; border-radius: 0; background: none; }
	td button:hover { background: var(--line); }
	td button[aria-checked='true'] { background: var(--accent); }
	td button:focus-visible { outline-offset: -2px; outline-color: var(--text); }
</style>
