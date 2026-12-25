<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import JobIcon from '#lib/components/JobIcon.svelte';
	import NewPassword from '#lib/components/NewPassword.svelte';
	import PartySize from '#lib/components/PartySize.svelte';
	import PerWeek from '#lib/components/PerWeek.svelte';
	import TimezoneSelect from '#lib/components/TimezoneSelect.svelte';
	import { duration } from '#lib/format.ts';
	import { PERMISSIONS } from '#lib/permissions.ts';
	import { maxPlayers } from '#lib/planner.ts';
	import type { SubmitFunction } from './$types';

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

	let links = $state<string[]>([]);
	const createLinks: SubmitFunction = () => async ({ result, update }) => {
		if (result.type === 'success' && result.data && 'invites' in result.data) {
			const base = new URL(resolve('/g/[code]/join', { code: data.code }), location.href).href;
			links = [...links, ...(result.data.invites as string[]).map((token) => `${base}#invite=${token}`)];
		}
		await update({ reset: false });
	};
	const cancelLinks: SubmitFunction = ({ cancel }) => {
		if (!confirm('Cancel all unused invite links? They stop working.')) return cancel();
		return async ({ result, update }) => {
			if (result.type === 'success') links = [];
			await update({ reset: false });
		};
	};

	const sections: Record<string, string> = $derived({ players: 'Players', joining: 'Joining', ...(data.leader?.discord ? { discord: 'Discord' } : {}), page: 'Group page', raids: 'Raids', leader: 'Leader password', end: 'Pause or delete' });
	let section = $state('players');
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
<div class="split">
	<div class="sections" role="group" aria-label="Settings">
		{#each Object.entries(sections) as [id, name] (id)}<button aria-pressed={section === id} onclick={() => (section = id)}>{name}</button>{/each}
	</div>
	<div class="panel">
	<section class="card" hidden={section !== 'players'}>
		<h2>Players</h2>
			{#if l.players.length}
				<p class="hint">Players use these permissions with their own password. Lock jobs on the <a href={resolve('/g/[code]/players', { code: data.code })}>Players page</a>.</p>
			<ul>
				{#each l.players as p (p.id)}
					<li>
						<h3>{p.name}<span class="icons">{#each p.jobs as j (j)}<JobIcon job={j} size={22} label />{/each}</span></h3>
						<div class="actions">
							<form method="POST" action="?/reset" use:enhance={ask(`Reset the password of ${p.name}?`)}><input type="hidden" name="id" value={p.id} /><IconButton class="quiet" icon="key" label="Reset password" /></form>
							<form method="POST" action="?/removePlayer" use:enhance={ask(`Remove ${p.name} from the group? Their jobs and times are deleted.`)}><input type="hidden" name="id" value={p.id} /><IconButton class="quiet danger" icon="bin" label="Remove player" /></form>
						</div>
						<form method="POST" action="?/permissions" class="permissions" aria-label="Permissions of {p.name}" onchange={(e) => e.currentTarget.requestSubmit()} use:enhance={save}>
							<input type="hidden" name="id" value={p.id} />
							{#each PERMISSIONS as permission (permission.id)}<label class="check" title={permission.text}><input type="checkbox" name="permission" value={permission.id} checked={p.permissions.includes(permission.id)} /> {permission.name}</label>{/each}
						</form>
						{@render message(p.id)}
					</li>
				{/each}
			</ul>
		{:else}<p class="hint">Nobody has joined yet.</p>{/if}
		{@render message('players')}
	</section>

	<section class="card" hidden={section !== 'page'}>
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

	<section class="card" hidden={section !== 'raids'}>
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

	<section class="card" hidden={section !== 'end'}>
		<h2>{l.group.active ? 'Pause the group' : 'Bring the group back'}</h2>
		<p class="hint">Inactive groups keep their data, but suggest no raids and never count as a conflict. Groups that nobody opens for six months are deleted either way.</p>
		<form method="POST" action="?/active" use:enhance={save}>
			<input type="hidden" name="active" value={String(!l.group.active)} />
			{@render message('active')}
			<button>{l.group.active ? 'Make inactive' : 'Make active'}</button>
		</form>
	</section>

	<section class="card" hidden={section !== 'joining'}>
		<h2>Joining</h2>
		<h3>Invite links</h3>
		<p class="hint">Each link lets one person in, without the join password, and expires after {l.inviteDays} days.</p>
		<form method="POST" action="?/invites" class="actions" use:enhance={createLinks}>
			<label class="inline">How many <select name="count" value="1">{#each { length: maxPlayers(l.group.size) }, i (i)}<option value={String(i + 1)}>{i + 1}</option>{/each}</select></label>
			<button class="primary">Create invite links</button>
		</form>
		{#if links.length}
			<div class="links">
				<p class="hint">Copy them now, they are not shown again. Send each one to a different person.</p>
				{#each links as link, i (link)}<CopyLink {link} label="Invite link {i + 1}" />{/each}
			</div>
		{/if}
		{@render message('invites')}
		{#if l.openInvites}
			<form method="POST" action="?/cancelInvites" class="actions unused" use:enhance={cancelLinks}>
				<span>{l.openInvites} unused {l.openInvites === 1 ? 'link' : 'links'}</span><IconButton class="quiet danger" icon="bin" label="Cancel all unused links" />
			</form>
		{/if}

		<h3 class="second">Join password</h3>
		<p class="hint">{l.group.has_password ? 'Anyone with the group link and this password can join. Changing or removing it logs out everyone except leaders.' : 'This group has none, so people can only join with an invite link.'}</p>
		<form method="POST" action="?/joinPassword" class="form" use:enhance>
			<NewPassword label="New join password" name="password" min={6} shown />
			<div class="actions">
				<button>{l.group.has_password ? 'Change join password' : 'Set join password'}</button>
				{#if l.group.has_password}<IconButton class="danger" form="remove-join" icon="bin" label="Remove join password" />{/if}
			</div>
		</form>
		<form id="remove-join" method="POST" action="?/removeJoinPassword" use:enhance={ask('Remove the join password? New people will need an invite link, and everyone except leaders is logged out.')}></form>
		{@render message('joinPassword')}
	</section>

	{#if l.discord}
		<section class="card" hidden={section !== 'discord'}>
			<h2>Discord</h2>
			{#if l.discord.channel}
				<p class="hint">The bot keeps a message about the group up to date, and posts reminders, schedule changes and notices in <strong>#{l.discord.channel.name}</strong>.</p>
				{#if l.discord.channel.blocked}<p class="notice error">The bot may not write there any more. Give it View Channel and Send Messages in that channel, then use <code>/raid-setup connect</code> there again.</p>{/if}
				<form method="POST" action="?/remind" class="actions" onchange={(e) => e.currentTarget.requestSubmit()} use:enhance={save}>
					<label class="inline">Reminder <select name="minutes" value={String(l.discord.channel.remind ?? 0)}>
						<option value="30">30 minutes before</option><option value="60">1 hour before</option><option value="120">2 hours before</option><option value="1440">1 day before</option><option value="0">None</option>
					</select></label>
				</form>
				<form method="POST" action="?/disconnect" class="stop" use:enhance={ask('Stop posting in this channel? The group itself stays.')}><button>Disconnect</button></form>
			{:else}
				<ol class="steps">
					{#if !l.discord.loggedIn}<li><span>So that the bot knows you lead this group:</span> <a class="button" href={resolve('/account')}>Log in with Discord</a></li>{/if}
					<li><span>Add the bot to your server:</span> <a class="button primary" href={l.discord.add} target="_blank" rel="noopener noreferrer">Add to Discord</a></li>
					<li><span>In the channel for this group, use <code>/raid-setup connect</code>.</span></li>
				</ol>
				<p class="hint">Everyone who can see that channel can join the group there without a password, and sees the players with their jobs, the lineups and the notices. Tell your players first.</p>
			{/if}
			{@render message('discord')}
		</section>
	{/if}

	<section class="card" hidden={section !== 'leader'}>
		<h2>Leader password</h2>
		<form method="POST" action="?/leaderPassword" class="form" use:enhance>
			<NewPassword label="New leader password" name="password" min={8} hint="Other leaders have to log in again." />
			{@render message('leaderPassword')}
			<div><button>Change leader password</button></div>
		</form>
	</section>

	<section class="card" hidden={section !== 'end'}>
		<h2>Delete the group</h2>
		<form method="POST" action="?/delete" class="form" use:enhance>
			<label><b>Type <em>{l.group.name}</em> to confirm</b> <span>This deletes all players, raids, notices, strats and images. It cannot be undone.</span><input name="confirm" autocomplete="off" required /></label>
			{@render message('delete')}
			<div><IconButton class="danger" icon="bin" label="Delete group" /></div>
		</form>
	</section>
	</div>
</div>
{/if}

<style>
	h1 { margin-bottom: 18px; }
	h2 { margin-bottom: 14px; }
	.login { max-width: 420px; }
	.message:empty, .message:not(:has(p)) { display: none; }
	.split { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 20px; align-items: start; }
	.sections { display: grid; gap: 2px; }
	.sections button { justify-content: start; background: none; color: var(--muted); }
	.sections button:hover { background: var(--raised); border-color: transparent; color: var(--text); }
	.sections button[aria-pressed='true'] { background: var(--tint); color: var(--text); }
	.panel { display: grid; gap: 14px; max-width: 760px; }
	li { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 10px 0; border-top: 1px solid var(--line); }
	li:last-child { padding-bottom: 0; }
	li h3 { flex: 1 1 180px; }
	.permissions { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 6px 20px; }
	li .message { flex-basis: 100%; }
	li .actions { gap: 4px 14px; }
	li div.actions { gap: 0; }
	h3 { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
	.icons { display: flex; flex-wrap: wrap; gap: 4px; }
	.hint { margin-bottom: 12px; }
	.stop { margin-top: 14px; }
	.steps { counter-reset: step; margin-bottom: 14px; }
	.steps li { counter-increment: step; min-height: 60px; }
	.steps li:first-child { border-top: 0; }
	.steps li::before { content: counter(step); color: var(--muted); }
	.steps span { flex: 1 1 200px; }
	.second { margin-top: 24px; padding-top: 18px; border-top: 1px solid var(--line); }
	section > h3 + .hint { margin-top: 2px; }
	section > form + .message, .links + .message { margin-top: 12px; }
	.links { display: grid; gap: 8px; margin-top: 14px; }
	.links .hint { margin: 0; }
	.unused { margin-top: 12px; color: var(--muted); font-size: 14px; }
	.check { margin-top: 6px; }
	li .check { margin: 0; }
	code { font-weight: 700; user-select: all; }
	@media (max-width: 900px) {
		.split { grid-template-columns: minmax(0, 1fr); gap: 14px; }
		.sections { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
	}
	@media (max-width: 640px) {
		li h3 { flex: 1; }
		.permissions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	}
</style>
