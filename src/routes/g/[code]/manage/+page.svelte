<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import JobIcon from '#lib/components/JobIcon.svelte';
	import PartySize from '#lib/components/PartySize.svelte';
	import PerWeek from '#lib/components/PerWeek.svelte';
	import TimezoneSelect from '#lib/components/TimezoneSelect.svelte';
	import { duration } from '#lib/format.ts';
	import { jobName } from '#lib/jobs.ts';

	let { data, form } = $props();
	const l = $derived(data.leader);
	let zone = $derived(data.leader?.group.timezone ?? 'UTC');
	let size = $derived(String(data.leader?.group.size ?? 8));
	const losesRaids = $derived(!!l && (size !== String(l.group.size) || zone !== l.group.timezone));

	const save = () => async ({ update }: { update: (o: { reset: boolean }) => Promise<void> }) => update({ reset: false });
	const ask = (question: string) => ({ cancel }: { cancel: () => void }) => {
		if (!confirm(question)) return cancel();
		return save();
	};
</script>

<svelte:head><title>Manage {data.name} – Raid Planner</title><meta name="robots" content="noindex" /></svelte:head>
{#snippet message(at: string)}
	<div aria-live="polite" class="message">
		{#if form?.at === at}
			{#if 'problem' in form && form.problem}<p class="notice error">{form.problem}</p>{/if}
			{#if 'done' in form && form.done}<p class="notice">{form.done}</p>{/if}
			{#if 'reset' in form && form.reset}<p class="notice warn">New password for {form.reset.name}: <code>{form.reset.password}</code><br />Send it to them now. It is not shown again.</p>{/if}
		{/if}
	</div>
{/snippet}

<a class="back" href={resolve('/g/[code]', { code: data.code })}>← Back to {data.name}</a>
<h1>{l ? 'Manage group' : 'Leader login'}</h1>
{#if l}{@render message('login')}{/if}

{#if !l}
	<form method="POST" action="?/login" class="form card login" use:enhance>
		<label>Leader password <input name="password" type="password" autocomplete="off" required /></label>
		{@render message('login')}
		<div><button class="primary">Log in</button></div>
	</form>
{:else}
<div class="columns">
	<section class="card wide">
		<h2>Players</h2>
		{#if l.players.length}
			<ul>
				{#each l.players as p (p.id)}
					<li>
						<h3>{p.name}<span class="icons">{#each p.jobs as j (j)}<JobIcon job={j} size={22} label />{/each}</span></h3>
						<form method="POST" action="?/player" class="actions" use:enhance={save}>
							<input type="hidden" name="id" value={p.id} />
							<label class="inline">Job
								<select name="locked" value={p.lockedJob ?? ''}>
									<option value="">Planner decides</option>
									{#each [...new Set([...p.jobs, ...(p.lockedJob ? [p.lockedJob] : [])])] as j (j)}<option value={j}>Always {jobName(j)}</option>{/each}
								</select>
							</label>
							<label class="check"><input type="checkbox" name="always" checked={p.alwaysIn} /> Always in the party when free</label>
							<button>Save</button>
						</form>
						<div class="actions">
							<form method="POST" action="?/reset" use:enhance={ask(`Reset the password of ${p.name}?`)}><input type="hidden" name="id" value={p.id} /><button>Reset password</button></form>
							<form method="POST" action="?/removePlayer" use:enhance={ask(`Remove ${p.name} from the group? Their jobs and times are deleted.`)}><input type="hidden" name="id" value={p.id} /><button>Remove player</button></form>
						</div>
						{@render message(p.id)}
					</li>
				{/each}
			</ul>
		{:else}<p class="hint">Nobody has joined yet.</p>{/if}
		{@render message('players')}
	</section>

	<section class="card">
		<h2>Group page</h2>
		<form method="POST" action="?/page" enctype="multipart/form-data" class="form" use:enhance={() => async ({ update, result, formElement }) => {
			await update({ reset: false });
			if (result.type === 'success') formElement.querySelectorAll<HTMLInputElement>('input[type=file]').forEach((i) => (i.value = ''));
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
			{@render message('page')}
			<div><button class="primary">Save group page</button></div>
		</form>
	</section>

	<section class="card">
		<h2>Raid settings</h2>
		<form method="POST" action="?/settings" class="form" use:enhance={save}>
			<PartySize bind:value={size} />
			<div>
				<label>Raid length <select name="minutes" value={String(l.group.raid_minutes)}>{#each l.raidMinutes as m (m)}<option value={String(m)}>{duration(m)}</option>{/each}</select></label>
			</div>
			<PerWeek min={l.group.raids_per_week_min} max={l.group.raids_per_week} />
			<label>Time zone <TimezoneSelect zones={l.zones} bind:value={zone} /></label>
			{#if losesRaids}<p class="notice warn">Changing the party size or time zone clears the confirmed raids.</p>{/if}
			{@render message('settings')}
			<div><button class="primary">Save raid settings</button></div>
		</form>
	</section>

	<section class="card">
		<h2>{l.group.active ? 'Pause the group' : 'Bring the group back'}</h2>
		<p class="hint">Inactive groups keep their data, but suggest no raids and never count as a conflict. Groups that nobody opens for six months are deleted either way.</p>
		<form method="POST" action="?/active" use:enhance={save}>
			<input type="hidden" name="active" value={String(!l.group.active)} />
			{@render message('active')}
			<button>{l.group.active ? 'Make inactive' : 'Make active'}</button>
		</form>
	</section>

	<section class="card">
		<h2>Passwords</h2>
		<form method="POST" action="?/joinPassword" class="form" use:enhance>
			<label>New join password <span>Everyone except leaders has to enter it again.</span><input name="password" type="text" autocomplete="off" required minlength="6" maxlength="200" /></label>
			{@render message('joinPassword')}
			<div><button>Change join password</button></div>
		</form>
		<form method="POST" action="?/leaderPassword" class="form second" use:enhance>
			<label>New leader password <span>Other leaders have to log in again.</span><input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="200" /></label>
			{@render message('leaderPassword')}
			<div><button>Change leader password</button></div>
		</form>
	</section>

	<section class="card">
		<h2>Delete the group</h2>
		<form method="POST" action="?/delete" class="form" use:enhance>
			<label><b>Type <em>{l.group.name}</em> to confirm</b> <span>This deletes all players, raids and images. It cannot be undone.</span><input name="confirm" autocomplete="off" required /></label>
			{@render message('delete')}
			<div><button class="danger">Delete group</button></div>
		</form>
	</section>
</div>
{/if}

<style>
	h1 { margin-bottom: 16px; }
	h2 { margin-bottom: 14px; }
	.login { max-width: 420px; }
	.message:empty, .message:not(:has(p)) { display: none; }
	.columns { columns: 2; column-gap: 16px; }
	.columns > .card { break-inside: avoid; margin-bottom: 16px; }
	.wide { column-span: all; }
	li { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding: 14px 0; border-top: 1px solid var(--line); }
	li:last-child { padding-bottom: 0; }
	li h3 { flex: 1 1 200px; }
	li select { width: 180px; }
	li .message { flex-basis: 100%; }
	h3 { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
	.icons { display: flex; flex-wrap: wrap; gap: 4px; }
	.hint { margin-bottom: 12px; }
	.second { margin-top: 20px; }
	.check { margin-top: 6px; }
	li .check { margin: 0 6px; }
	code { font-weight: 700; user-select: all; }
	@media (max-width: 860px) { .columns { columns: 1; } li h3 { flex-basis: 100%; } }
</style>
