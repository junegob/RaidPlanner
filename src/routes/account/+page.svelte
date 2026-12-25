<script lang="ts">
	import { enhance } from '$app/forms';
	import Avatar from '#lib/components/Avatar.svelte';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import LoginButton from '#lib/components/LoginButton.svelte';
	let { data, form } = $props();
	const several = $derived(data.logins.filter((l) => l.connected).length > 1);
</script>

<svelte:head><title>{data.signedIn ? 'Account' : 'Log in'} – Raid Planner</title></svelte:head>
<h1>{data.signedIn ? 'Account' : 'Log in'}</h1>
<div class="narrow form">
	<p class="hint">{data.signedIn ? 'Your groups and your Greed Sheet are on every device where you log in.' : 'One account for Raid Planner and Greed Sheet. Both also work without one.'}</p>
	<div aria-live="polite">{#if form?.problem ?? data.problem}<p class="notice error">{form?.problem ?? data.problem}</p>{/if}</div>

	{#if data.signedIn}
		<ul class="card">
			{#each data.logins as l (l.id)}
				<li>
					{#if l.id === 'discord' && data.account.avatar}<Avatar avatar={data.account.avatar} size={40} />{/if}
					<span class="who"><strong>{l.name}</strong>{#if l.connected}<small>{l.user ?? 'Connected'}</small>{/if}</span>
					{#if l.id === 'discord' && l.connected}<a class="button icon quiet" href={resolve('/account/login/[provider]', { provider: 'discord' })} data-sveltekit-reload data-sveltekit-preload-data="off" title="Update name and picture" aria-label="Update name and picture"><Icon name="refresh" /></a>{/if}
					{#if !l.connected}<LoginButton provider={l.id} name={l.name} connect />
					{:else if several}<form method="POST" action="?/disconnect" use:enhance><input type="hidden" name="provider" value={l.id} /><button class="quiet">Disconnect</button></form>{/if}
				</li>
			{/each}
		</ul>
		<div class="actions">
			<form method="POST" action="?/logout" use:enhance><button>Log out</button></form>
			<form method="POST" action="?/delete" use:enhance={({ cancel }) => { if (!confirm('Delete your account? This also deletes the Greed Sheet saved in it. Your players and groups stay, and you can enter them again with their passwords.')) cancel(); }}><button class="quiet danger">Delete account</button></form>
		</div>
	{:else}
		<div class="card logins">
			{#each data.logins as l (l.id)}<LoginButton provider={l.id} name={l.name} to={data.to} />{/each}
		</div>
		<p class="hint">Groups you are in on this browser move to your account. We don't get your email address. <a href="/privacy.html#accounts" data-sveltekit-reload>What is stored</a></p>
		<p class="hint">By logging in you agree to the <a href="/terms.html" data-sveltekit-reload>terms of use</a>.</p>
	{/if}
</div>

<style>
	h1 { margin-bottom: 4px; }
	.logins { display: grid; gap: 10px; }
	ul { padding-block: 6px; }
	li { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 60px; }
	li + li { border-top: 1px solid var(--line); }
	.who { flex: 1; min-width: 0; }
	strong { display: block; font-weight: 600; }
	small { color: var(--muted); font-size: 13px; }
</style>
