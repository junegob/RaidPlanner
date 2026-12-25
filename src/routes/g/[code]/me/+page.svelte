<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import InDiscord from '#lib/components/InDiscord.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import JobPicker from '#lib/components/JobPicker.svelte';
	import NewPassword from '#lib/components/NewPassword.svelte';
	import TimezoneSelect from '#lib/components/TimezoneSelect.svelte';
	import WeekGrid from '#lib/components/WeekGrid.svelte';
	import { jobName } from '#lib/jobs.ts';
	import { loadMyJobs, saveMyJobs } from '#lib/my-jobs.ts';

	let { data, form } = $props();
	const EMPTY = '0'.repeat(336);
	let jobs = $state<string[]>([]);
	let free = $state(EMPTY);
	let timezone = $state('UTC');
	let filled = $state(false);
	let source = $state('');
	let busy = $state(false);

	// Start from the saved entry, also right after logging in on this page.
	let shownFor: string | null | undefined;
	$effect.pre(() => {
		const who = data.me?.name ?? null;
		untrack(() => {
			if (who === shownFor) return;
			shownFor = who;
			if (data.me) ({ free, timezone } = data.me), (jobs = [...data.me.jobs]), (filled = false);
		});
	});
	onMount(() => {
		if (data.me) return;
		jobs = loadMyJobs();
		filled = jobs.length > 0;
	});
	function copy() {
		const from = data.elsewhere.find((e) => e.code === source);
		if (from) ({ free, timezone } = from);
	}
</script>

<svelte:head><title>My jobs and times – {data.group.name}</title><meta name="robots" content="noindex" /></svelte:head>
<a class="back" href={resolve('/g/[code]', { code: data.group.code })}>← Back to {data.group.name}</a>
<h1>My jobs and times</h1>
<div aria-live="polite">
	{#if form?.done}<p class="notice">{form.done}</p>{/if}
</div>

{#if !data.me && data.players.length}
	<details class="card" open={!!form?.loginProblem || data.full}>
		<summary>Already added yourself? Log in</summary>
		{#if form?.loginProblem}<p class="notice error" role="alert">{form.loginProblem}</p>{/if}
		<form method="POST" action="?/login" class="form" use:enhance>
			<label>Your name <select name="player" required><option value="">Choose…</option>{#each data.players as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
			<label>Your password <input name="password" type="password" autocomplete="off" required /></label>
			<div><button class="primary">Log in</button></div>
		</form>
	</details>
{/if}

{#if !data.me && data.full}
	<p class="notice">This group is full, so new players cannot join.</p>
{:else}
	<form
		method="POST"
		action="?/save"
		class="form"
		use:enhance={() => {
			busy = true;
			if (!data.me && !loadMyJobs().length) saveMyJobs($state.snapshot(jobs));
			return async ({ update }) => { await update({ reset: false }); busy = false; };
		}}
	>
		<div class="card form">
		<div class="row">
			<label>Character name <input name="name" required maxlength="40" autocomplete="off" value={data.me?.name ?? ''} /></label>
			<label>Your time zone <TimezoneSelect zones={data.zones} bind:value={timezone} guess={!data.me} /></label>
		</div>
		<InDiscord channel={data.channel} />
		{#if data.me && data.ping !== null}<input type="hidden" name="has-ping" value="1" /><label class="check"><input type="checkbox" name="ping" checked={data.ping} /> Ping me on Discord before my raids</label>{/if}
		{#if !data.me}
			<NewPassword label="Choose a password" name="password" min={6} hint="For changing your entry later, or from another device." />
		{/if}
		</div>
		<div class="part card">
			<h2>Jobs</h2>
			{#if filled}<p class="hint">Filled in from <a href={resolve('/settings/jobs')}>My jobs</a>. Changes here only count for this group.</p>{/if}
			{#if data.me?.lockedJob}<p class="notice">Your leader has locked you to {jobName(data.me.lockedJob)}.</p>{/if}
			<JobPicker bind:jobs />
		</div>
		<div class="part card">
			<h2>When are you free every week?</h2>
			{#if data.elsewhere.length}
				<div class="actions">
					<select bind:value={source} aria-label="Group to copy from"><option value="">Copy from another group…</option>{#each data.elsewhere as e (e.code)}<option value={e.code}>{e.name}</option>{/each}</select>
					<button type="button" disabled={!source} onclick={copy}>Copy times</button>
				</div>
			{/if}
			<WeekGrid bind:free />
		</div>
		<div aria-live="polite">{#if form?.problem}<p class="notice error">{form.problem}</p>{/if}</div>
		<div><button class="primary" disabled={busy}>{data.me ? 'Save' : 'Join as a player'}</button></div>
	</form>
{/if}

<details class="card last" open={!!form?.passwordProblem}>
	<summary>{data.me ? 'Password and leaving' : 'Leaving'}</summary>
	{#if data.me}
		<form method="POST" action="?/password" class="form" use:enhance>
			<NewPassword label="New password" name="password" min={6} />
			<div aria-live="polite">{#if form?.passwordProblem}<p class="notice error">{form.passwordProblem}</p>{/if}</div>
			<div><button>Change password</button></div>
		</form>
	{/if}
	<div class="actions leave">
		<form method="POST" action="?/forget" use:enhance><IconButton icon="leave" label="Log out of this group" /></form>
		{#if data.me}
			<form method="POST" action="?/remove" use:enhance={({ cancel }) => { if (!confirm('Delete your entry from this group? This cannot be undone.')) cancel(); }}><IconButton class="danger" icon="bin" label="Delete my entry" /></form>
		{/if}
	</div>
</details>

<style>
	h1 { margin-bottom: 18px; }
	.notice { margin-bottom: 14px; }
	details { margin-bottom: 14px; }
	summary { font-weight: 600; }
	details form { max-width: 420px; margin-top: 14px; }
	.part { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
	.part select { width: auto; }
	.last { margin-top: 18px; }
	.last .actions { margin-top: 16px; }
</style>
