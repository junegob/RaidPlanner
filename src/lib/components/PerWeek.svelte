<script lang="ts">
	let { min = 1, max = 2 }: { min?: number; max?: number } = $props();
	let low = $derived(String(min));
	let high = $derived(String(max));
	const counts = ['1', '2', '3', '4', '5', '6', '7'];
</script>

<fieldset>
	<legend>Raids per week</legend>
	<p class="hint">The planner tries to reach the minimum with any party that works. More raids, up to the maximum, are optional and only suggested when a standard party fits.</p>
	<div class="row">
		<label>At least <select name="perWeekMin" bind:value={low} onchange={() => { if (high < low) high = low; }}>{#each counts as n (n)}<option>{n}</option>{/each}</select></label>
		<label>At most <select name="perWeekMax" bind:value={high} onchange={() => { if (low > high) low = high; }}>{#each counts as n (n)}<option>{n}</option>{/each}</select></label>
	</div>
</fieldset>

<style>
	fieldset { border: 0; }
	legend { font-size: 14px; font-weight: 600; }
	.hint { margin: 2px 0 8px; font-size: 13px; }
</style>
