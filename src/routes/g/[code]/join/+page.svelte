<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	let { data, form } = $props();

	// The secret part of an invite link comes after the #, which browsers never send to the server.
	let invite = $state('');
	onMount(() => {
		const read = () => (invite = new URLSearchParams(location.hash.slice(1)).get('invite') ?? '');
		read();
		addEventListener('hashchange', read);
		return () => removeEventListener('hashchange', read);
	});

	type View = 'invite' | 'password' | 'player' | 'leader' | 'closed';
	let chosen = $state<View | null>(null);
	const view = $derived<View>(chosen ?? (invite ? 'invite' : data.hasPassword ? 'password' : 'closed'));
	let shown = $state<View | null>(null);
	const keep = () => {
		const from = view;
		return async ({ update }: { update: (o: { reset: boolean }) => Promise<void> }) => {
			shown = from;
			await update({ reset: false });
		};
	};
	const problem = $derived(shown === view ? form?.problem : null);
</script>

<svelte:head><title>{data.name} – Raid Planner</title><meta name="robots" content="noindex" /></svelte:head>
<div class="narrow">
	<div class="card form">
		<h1>{data.name}</h1>
		{#if view === 'invite'}
			<form method="POST" action="?/invite" class="form" use:enhance={keep}>
				<p>You have been invited to this group.</p>
				<input type="hidden" name="invite" value={invite} />
				{@render message()}
				<div><button class="primary">Join group</button></div>
			</form>
		{:else if view === 'password' || view === 'leader'}
			<form method="POST" action="?/password" class="form" use:enhance={keep}>
				{#if view === 'password'}<p class="hint">Enter the join password your leader gave you. Leaders can use the leader password.</p>{/if}
				<label>{view === 'leader' ? 'Leader password' : 'Password'} <input name="password" type="password" autocomplete="off" required /></label>
				{@render message()}
				<div><button class="primary">Enter group</button></div>
			</form>
		{:else if view === 'player'}
			<form method="POST" action="?/player" class="form" use:enhance={keep}>
				<label>Character name <input name="name" autocomplete="off" required maxlength="40" /></label>
				<label>Your own password <span>The one you chose when you joined.</span><input name="password" type="password" autocomplete="current-password" required /></label>
				{@render message()}
				<div><button class="primary">Enter group</button></div>
			</form>
		{:else}
			<p>You need an invite link to join this group. Ask your leader for one.</p>
		{/if}
		{#if view !== 'invite' && data.account.available && !data.account.signedIn}<p class="hint">Joined with your account or in Discord? <a href="{resolve('/account')}?to={encodeURIComponent(resolve('/g/[code]', { code: data.code }))}">Log in</a></p>{/if}
		<div class="others">
			{#if view !== 'player'}<button onclick={() => (chosen = 'player')}>I'm already a player here</button>{/if}
			{#if !data.hasPassword && view !== 'leader'}<button onclick={() => (chosen = 'leader')}>I'm a leader</button>{/if}
			{#if chosen}<button onclick={() => (chosen = null)}>Back</button>{/if}
		</div>
	</div>
</div>

{#snippet message()}
	<div aria-live="polite">{#if problem}<p class="notice error">{problem}</p>{/if}</div>
{/snippet}

<style>
	.narrow { max-width: 440px; }
	.others { display: flex; flex-wrap: wrap; gap: 4px 16px; padding-top: 12px; border-top: 1px solid var(--line); }
	.others button { min-height: 32px; padding: 4px 0; font-weight: 400; background: none; border: 0; color: var(--accent); font-size: 14px; text-decoration: underline; }
</style>
