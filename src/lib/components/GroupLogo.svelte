<script lang="ts">
	import { resolve } from '$app/paths';
	let { group, size }: { group: { code: string; name: string; logo: string | null }; size: number } = $props();
</script>

{#if group.logo}<img src="{resolve('/g/[code]/image/[kind]', { code: group.code, kind: 'logo' })}?v={group.logo}" alt="" width={size} height={size} />
{:else}<span aria-hidden="true" style:width="{size}px" style:height="{size}px" style:font-size="{size * 0.5}px">{[...group.name][0]?.toUpperCase()}</span>{/if}

<style>
	img, span { flex: none; border-radius: 20%; object-fit: contain; }
	span { display: grid; place-items: center; background: var(--tint); color: var(--accent); font-weight: 700; line-height: 1; }
</style>
