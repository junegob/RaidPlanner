<script lang="ts">
	import { enhance } from '$app/forms';
	import TimezoneSelect from '#lib/components/TimezoneSelect.svelte';
	import { duration } from '#lib/format.ts';
	let { data, form } = $props();
	let timezone = $state('UTC');
	let busy = $state(false);
</script>

<svelte:head><title>Create a group – Raid Planner</title></svelte:head>
<h1>Create a group</h1>
<p class="hint">You can add a description, logo and picture afterwards.</p>
<div aria-live="polite">{#if form?.problem}<p class="notice error">{form.problem}</p>{/if}</div>

<form method="POST" class="form" use:enhance={() => { busy = true; return async ({ update }) => { await update({ reset: false }); busy = false; }; }}>
	<label>Group name <input name="name" required maxlength="60" /></label>
	<div class="row">
		<label>Players <select name="size"><option value="8">8 (full party)</option><option value="4">4 (light party)</option></select></label>
		<label>Raid length <select name="minutes" value="180">{#each data.raidMinutes as m (m)}<option value={String(m)}>{duration(m)}</option>{/each}</select></label>
		<label>Raids per week <select name="perWeek" value="2">{#each [1, 2, 3, 4, 5, 6, 7] as n (n)}<option value={String(n)}>{n}</option>{/each}</select></label>
	</div>
	<label>Time zone <span>Raids keep the same clock time here all year. Every player sets their own zone.</span><TimezoneSelect zones={data.zones} bind:value={timezone} guess /></label>
	<label>Join password <span>Share this with your players, together with the group link.</span><input name="join" type="text" autocomplete="off" required minlength="6" maxlength="200" /></label>
	<label>Leader password <span>Keep this one to yourself. It cannot be recovered if you lose it.</span><input name="leader" type="password" autocomplete="new-password" required minlength="8" maxlength="200" /></label>
	<p class="hint">Groups are not backed up. If the server's disk fails, you would have to set the group up again. Groups that nobody opens for six months are deleted.</p>
	<div><button disabled={busy}>Create group</button></div>
</form>
