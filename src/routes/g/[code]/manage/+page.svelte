<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import TimezoneSelect from '#lib/components/TimezoneSelect.svelte';
	import { duration } from '#lib/format.ts';
	import { jobName } from '#lib/jobs.ts';

	let { data, form } = $props();
	const l = $derived(data.leader);
	let zone = $derived(data.leader?.group.timezone ?? 'UTC');
	let size = $derived(String(data.leader?.group.size ?? 8));
	const losesRaids = $derived(!!l && (size !== String(l.group.size) || zone !== l.group.timezone));

	const save = () => async ({ update }: { update: (o: { reset: boolean }) => Promise<void> }) => {
		await update({ reset: false });
		window.scrollTo({ top: 0 });
	};
	const ask = (question: string) => ({ cancel }: { cancel: () => void }) => {
		if (!confirm(question)) return cancel();
		return save();
	};
</script>

<svelte:head><title>Manage {data.name} – Raid Planner</title><meta name="robots" content="noindex" /></svelte:head>
<p><a href={resolve('/g/[code]', { code: data.code })}>Back to {data.name}</a></p>
<h1>{l ? 'Manage group' : 'Leader login'}</h1>
<div aria-live="polite">
	{#if form?.problem}<p class="notice error">{form.problem}</p>{/if}
	{#if form?.done}<p class="notice">{form.done}</p>{/if}
	{#if form?.reset}<p class="notice warn">New password for {form.reset.name}: <code>{form.reset.password}</code><br />Send it to them now. It is not shown again.</p>{/if}
</div>

{#if !l}
	<form method="POST" action="?/login" class="form" use:enhance>
		<label>Leader password <input name="password" type="password" autocomplete="off" required /></label>
		<div><button>Log in</button></div>
	</form>
{:else}
	<section>
		<h2>Players</h2>
		{#if l.players.length}
			<ul>
				{#each l.players as p (p.id)}
					<li class="card">
						<h3>{p.name}</h3>
						<form method="POST" action="?/player" class="actions" use:enhance={save}>
							<input type="hidden" name="id" value={p.id} />
							<label class="inline">Job
								<select name="locked" value={p.lockedJob ?? ''}>
									<option value="">Planner decides</option>
									{#each [...new Set([...p.jobs, ...(p.lockedJob ? [p.lockedJob] : [])])] as j (j)}<option value={j}>Always {jobName(j)}</option>{/each}
								</select>
							</label>
							<label class="check"><input type="checkbox" name="always" checked={p.alwaysIn} /> Always in the party when free</label>
							<button class="quiet">Save</button>
						</form>
						<div class="actions">
							<form method="POST" action="?/reset" use:enhance={ask(`Reset the password of ${p.name}?`)}><input type="hidden" name="id" value={p.id} /><button class="small">Reset password</button></form>
							<form method="POST" action="?/removePlayer" use:enhance={ask(`Remove ${p.name} from the group? Their jobs and times are deleted.`)}><input type="hidden" name="id" value={p.id} /><button class="small">Remove player</button></form>
						</div>
					</li>
				{/each}
			</ul>
		{:else}<p class="hint">Nobody has joined yet.</p>{/if}
	</section>

	<section>
		<h2>Group page</h2>
		<form method="POST" action="?/page" enctype="multipart/form-data" class="form" use:enhance={() => async ({ update, result, formElement }) => {
			await update({ reset: false });
			if (result.type === 'success') formElement.querySelectorAll<HTMLInputElement>('input[type=file]').forEach((i) => (i.value = ''));
			window.scrollTo({ top: 0 });
		}}>
			<label>Group name <input name="name" required maxlength="60" value={l.group.name} /></label>
			<label>Short description <textarea name="description" rows="3" maxlength="500" value={l.group.description}></textarea></label>
			<label>FFLogs link <input name="fflogs" type="url" maxlength="300" placeholder="https://www.fflogs.com/guild/id/…" value={l.group.fflogs_url ?? ''} /></label>
			{#each [['logo', 'Logo'], ['picture', 'Group picture']] as [kind, label] (kind)}
				<div>
					<label>{label} <span>JPEG, PNG, WebP or GIF, up to 5 MB.</span><input name={kind} type="file" accept="image/jpeg,image/png,image/webp,image/gif" /></label>
					{#if l.images.includes(kind)}<label class="check"><input type="checkbox" name="remove-{kind}" /> Remove the current {label.toLowerCase()}</label>{/if}
				</div>
			{/each}
			<div><button>Save group page</button></div>
		</form>
	</section>

	<section>
		<h2>Raid settings</h2>
		<form method="POST" action="?/settings" class="form" use:enhance={save}>
			<div class="row">
				<label>Players <select name="size" bind:value={size}><option value="8">8 (full party)</option><option value="4">4 (light party)</option></select></label>
				<label>Raid length <select name="minutes" value={String(l.group.raid_minutes)}>{#each l.raidMinutes as m (m)}<option value={String(m)}>{duration(m)}</option>{/each}</select></label>
				<label>Raids per week <select name="perWeek" value={String(l.group.raids_per_week)}>{#each [1, 2, 3, 4, 5, 6, 7] as n (n)}<option value={String(n)}>{n}</option>{/each}</select></label>
			</div>
			<label>Time zone <TimezoneSelect zones={l.zones} bind:value={zone} /></label>
			{#if losesRaids}<p class="notice warn">Changing the party size or time zone clears the confirmed raids.</p>{/if}
			<div><button>Save raid settings</button></div>
		</form>
	</section>

	<section>
		<h2>{l.group.active ? 'Pause the group' : 'Bring the group back'}</h2>
		<p class="hint">Inactive groups keep their data, but suggest no raids and never count as a conflict. Groups that nobody opens for six months are deleted either way.</p>
		<form method="POST" action="?/active" use:enhance={save}>
			<input type="hidden" name="active" value={String(!l.group.active)} />
			<button class="quiet">{l.group.active ? 'Make inactive' : 'Make active'}</button>
		</form>
	</section>

	<section>
		<h2>Passwords</h2>
		<form method="POST" action="?/joinPassword" class="form" use:enhance>
			<label>New join password <span>Everyone except leaders has to enter it again.</span><input name="password" type="text" autocomplete="off" required minlength="6" maxlength="200" /></label>
			<div><button class="quiet">Change join password</button></div>
		</form>
		<form method="POST" action="?/leaderPassword" class="form second" use:enhance>
			<label>New leader password <span>Other leaders have to log in again.</span><input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="200" /></label>
			<div><button class="quiet">Change leader password</button></div>
		</form>
	</section>

	<section>
		<h2>Delete the group</h2>
		<form method="POST" action="?/delete" class="form" use:enhance>
			<label>Type <em>{l.group.name}</em> to confirm <span>This deletes all players, raids and images. It cannot be undone.</span><input name="confirm" autocomplete="off" required /></label>
			<div><button class="danger">Delete group</button></div>
		</form>
	</section>
{/if}

<style>
	h1 { margin: 0.4rem 0 1.25rem; }
	ul { list-style: none; display: grid; gap: 0.75rem; }
	li { display: grid; gap: 0.6rem; }
	.inline { display: inline-flex; align-items: center; gap: 0.5rem; }
	.inline select { width: auto; margin: 0; }
	.second { margin-top: 1.5rem; }
	code { font: inherit; font-weight: 700; user-select: all; }
</style>
