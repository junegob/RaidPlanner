<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from './Icon.svelte';
	/** `avatar` is only the name of the picture. Without one, or if it does not load, there is a person icon. */
	let { avatar, size }: { avatar: string | null; size: number } = $props();
	let broken = $state<string | null>(null);
	// Not `onerror`: Svelte would put that into the page as inline code, which the security policy blocks.
	const watch = (img: HTMLImageElement) => {
		const fail = () => (broken = avatar);
		if (img.complete && !img.naturalWidth) fail();
		img.addEventListener('error', fail);
		return () => img.removeEventListener('error', fail);
	};
</script>

{#if avatar && broken !== avatar}<img {@attach watch} src="{resolve('/account/avatar')}?v={avatar}" width={size} height={size} alt="" />{:else}<Icon name="person" />{/if}

<style>
	img { border-radius: 50%; object-fit: cover; }
</style>
