<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon, { type IconName } from './Icon.svelte';
	import IconButton from './IconButton.svelte';

	interface Props {
		group: { code: string; name: string; description: string; fflogs_url: string | null };
		head: { images: { logo?: string; picture?: string }; news: number; players: number; gear: boolean };
		isLeader: boolean;
		isPlayer: boolean;
		tab: 'raids' | 'calendar' | 'notices' | 'strats' | 'gear' | 'players';
		about: string;
		/** The answer to the last form, shown as a message at the bottom. */
		form?: { problem?: string; done?: string } | null;
	}
	let { group, head, isLeader, isPlayer, tab, about, form = null }: Props = $props();
	const code = $derived(group.code);

	const tabs = $derived([
		{ id: 'raids', name: 'Raids', href: resolve('/g/[code]', { code }), count: 0 },
		{ id: 'calendar', name: 'Calendar', href: resolve('/g/[code]/calendar', { code }), count: 0 },
		{ id: 'notices', name: 'Notices', href: resolve('/g/[code]/notices', { code }), count: head.news },
		{ id: 'strats', name: 'Strats', href: resolve('/g/[code]/strats', { code }), count: 0 },
		...(head.gear ? [{ id: 'gear', name: 'Gear', href: resolve('/g/[code]/gear', { code }), count: 0 }] : []),
		{ id: 'players', name: 'Players', href: resolve('/g/[code]/players', { code }), count: head.players }
	]);

	let closed = $state<unknown>(null);
	const toast = $derived(form && form !== closed ? (form.problem ?? form.done) : null);
	// Good news goes away by itself; a problem stays until it is closed.
	$effect(() => {
		const shown = form;
		if (!shown || shown.problem) return;
		const timer = setTimeout(() => (closed = shown), 5000);
		return () => clearTimeout(timer);
	});
	let copied = $state(false);
	async function copyLink() {
		await navigator.clipboard.writeText(new URL(resolve('/g/[code]', { code }), location.href).href);
		copied = true;
		setTimeout(() => (copied = false), 3000);
	}
	const image = (kind: 'logo' | 'picture', version: string) => `${resolve('/g/[code]/image/[kind]', { code, kind })}?v=${version}`;
</script>

{#snippet iconLink(href: string, label: string, icon: IconName)}
	<a class="button icon" {href} aria-label={label} title={label}><Icon name={icon} /></a>
{/snippet}

{#if tab === 'raids' && head.images.picture}<img class="picture" src={image('picture', head.images.picture)} alt="" />{/if}
<div class="head">
	{#if head.images.logo}<img class="logo" src={image('logo', head.images.logo)} alt="" />{/if}
	<div class="title">
		<h1>{group.name}</h1>
		<p class="hint">{about}</p>
	</div>
	<div class="actions">
		{#if isPlayer}{@render iconLink(resolve('/g/[code]/me', { code }), 'My jobs and times here', 'jobs')}
		{:else}<a class="button primary" href={resolve('/g/[code]/me', { code })}>Add my jobs and times</a>{/if}
		{@render iconLink(resolve('/g/[code]/manage', { code }), isLeader ? 'Manage group' : 'Leader login', isLeader ? 'sliders' : 'key')}
		<IconButton icon={copied ? 'check' : 'link'} label="Copy group link" onclick={copyLink} />
		{#if group.fflogs_url}<a class="button icon" href={group.fflogs_url} target="_blank" rel="noopener noreferrer" aria-label="FFLogs" title="FFLogs"><Icon name="chart" /></a>{/if}
	</div>
</div>
{#if tab === 'raids' && group.description}<p class="description">{group.description}</p>{/if}

<nav class="segments" aria-label="Group">
	{#each tabs as t (t.id)}
		<a class="button" href={t.href} aria-current={t.id === tab ? 'page' : undefined}>{t.name}{#if t.count}<span class={{ news: t.id === 'notices' }}>{t.count}{#if t.id === 'notices'}<span class="visually-hidden"> new</span>{/if}</span>{/if}</a>
	{/each}
</nav>

<div class="toast-area" role="status">
	{#if copied}<div class="toast"><span>Link copied</span></div>
	{:else if toast}<div class="toast"><span>{toast}</span><IconButton icon="cross" label="Close" onclick={() => (closed = form)} /></div>{/if}
</div>

<style>
	.picture { width: 100%; height: clamp(110px, 16vw, 180px); margin-bottom: 18px; object-fit: cover; border-radius: 12px; }
	.head { display: flex; flex-wrap: wrap; gap: 12px 16px; align-items: center; margin-bottom: 18px; }
	.logo { width: 56px; height: 56px; object-fit: contain; border-radius: 12px; }
	.title { flex: 1 1 220px; min-width: 0; }
	.description { max-width: 720px; margin-bottom: 18px; white-space: pre-line; }
	.segments { margin-bottom: 16px; }
	.segments span { color: var(--muted); font-weight: 400; }
	.segments .news { min-width: 20px; padding: 0 6px; border-radius: 10px; background: var(--accent); color: var(--on-accent); font-size: 13px; font-weight: 600; line-height: 20px; text-align: center; }
	.toast-area { position: fixed; left: 50%; bottom: 20px; translate: -50%; z-index: 5; }
	.toast { display: flex; align-items: center; gap: 10px; width: max-content; max-width: calc(100vw - 24px); min-height: 48px; padding: 4px 18px; background: var(--text); color: var(--bg); border-radius: 12px; }
	.toast :global(button) { margin-right: -14px; background: none; }
	@media (max-width: 560px) { .segments { width: 100%; } .segments > a { flex: 1 0 auto; padding-inline: 8px; gap: 5px; font-size: 14px; } }
</style>
