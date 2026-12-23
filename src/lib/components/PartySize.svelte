<script lang="ts">
	let { value = $bindable('8') }: { value?: string } = $props();
	const sizes = [
		{ value: '8', name: 'Full party', text: '8 players: 2 tanks, 2 healers, 4 DPS' },
		{ value: '4', name: 'Light party', text: '4 players: 1 tank, 1 healer, 2 DPS' }
	];
</script>

<fieldset>
	<legend>Party</legend>
	{#each sizes as s (s.value)}
		<label><input type="radio" name="size" value={s.value} bind:group={value} /><span><strong>{s.name}</strong>{s.text}</span></label>
	{/each}
</fieldset>

<style>
	fieldset { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px; border: 0; }
	legend { margin-bottom: 4px; font-size: 14px; font-weight: 600; }
	label { display: flex; align-items: center; gap: 12px; padding: 12px; background: var(--bg); border: 1px solid var(--line); border-radius: 10px; cursor: pointer; }
	label:hover { border-color: var(--edge); }
	label:has(:checked) { border-color: var(--accent); background: var(--tint); }
	strong { display: block; color: var(--text); font-size: 15px; }
</style>
