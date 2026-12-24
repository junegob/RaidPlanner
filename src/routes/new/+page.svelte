<script lang="ts">
	import { enhance } from '$app/forms';
	import NewPassword from '#lib/components/NewPassword.svelte';
	import PartySize from '#lib/components/PartySize.svelte';
	import PerWeek from '#lib/components/PerWeek.svelte';
	import TimezoneSelect from '#lib/components/TimezoneSelect.svelte';
	import { duration } from '#lib/format.ts';
	let { data, form } = $props();
	let timezone = $state('UTC');
	let busy = $state(false);
</script>

<svelte:head><title>Create a group – Raid Planner</title></svelte:head>
<div class="narrow">
	<h1>Create a group</h1>
	<p class="hint">You can add a description, logo and picture afterwards.</p>
	<form method="POST" class="form card" use:enhance={() => { busy = true; return async ({ update }) => { await update({ reset: false }); busy = false; }; }}>
		<label>Group name <input name="name" required maxlength="60" /></label>
		<PartySize />
		<label>Raid length <select name="minutes" value="180">{#each data.raidMinutes as m (m)}<option value={String(m)}>{duration(m)}</option>{/each}</select></label>
		<PerWeek />
		<label>Time zone <span>Raids keep the same clock time here all year. Every player sets their own zone.</span><TimezoneSelect zones={data.zones} bind:value={timezone} guess /></label>
		<NewPassword label="Join password (optional)" name="join" min={6} hint="Share it with your players, together with the group link. If you leave it empty, people can only join with the invite links you create." shown required={false} />
		<NewPassword label="Leader password" name="leader" min={8} hint="Keep this one to yourself. It cannot be recovered if you lose it." />
		<p class="hint">Groups that nobody opens for six months are deleted. By creating a group you agree to the <a href="/terms.html" data-sveltekit-reload>terms of use</a>.</p>
		<div aria-live="polite">{#if form?.problem}<p class="notice error">{form.problem}</p>{/if}</div>
		<div><button class="primary" disabled={busy}>Create group</button></div>
	</form>
</div>

<style>
	.hint { margin-top: 4px; }
	.card { margin-top: 16px; }
</style>
