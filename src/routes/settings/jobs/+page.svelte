<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import JobPicker from '#lib/components/JobPicker.svelte';
	import { loadMyJobs, saveMyJobs } from '#lib/my-jobs.ts';

	let { data, form } = $props();
	let jobs = $state<string[]>([]);
	let ready = $state(false);
	let stored = $state(true);
	onMount(() => {
		jobs = loadMyJobs();
		ready = true;
	});
	$effect(() => {
		const current = $state.snapshot(jobs);
		if (ready) stored = saveMyJobs(current);
	});
	const outdated = $derived(data.entries.filter((e) => e.jobs.join() !== jobs.join()));
</script>

<svelte:head><title>My jobs – Raid Planner</title></svelte:head>
<h1>My jobs</h1>
<p class="hint">Your usual jobs, favourite first. They are filled in when you join a group, and you can still change them there. {stored ? 'Saved automatically in this browser.' : 'This browser does not allow saving, so they will be lost when you leave.'}</p>

<form method="POST" class="form wide" use:enhance={() => async ({ update }) => update({ reset: false })}>
	<JobPicker bind:jobs />
	{#if ready && jobs.length && outdated.length}
		<div class="card">
			<h2>Update groups you already joined?</h2>
			{#each outdated as e (e.code)}
				<label class="check"><input type="checkbox" name="group" value={e.code} /> {e.name} <span class="who">as {e.player}</span></label>
			{/each}
			<button>Use these jobs there too</button>
		</div>
	{/if}
	<div aria-live="polite">
		{#if form?.problem}<p class="notice error">{form.problem}</p>{/if}
		{#if form?.done}<p class="notice">{form.done}</p>{/if}
	</div>
</form>

<style>
	.form { margin-top: 1.25rem; }
	.card { display: grid; gap: 0.5rem; justify-items: start; }
	.who { color: var(--muted); }
</style>
