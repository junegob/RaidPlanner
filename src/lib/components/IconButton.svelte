<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import Icon, { type IconName } from './Icon.svelte';
	/** The label is the tooltip and what screen readers say. */
	let { icon, label, class: kind = '', ...rest }: { icon: IconName; label: string; class?: string } & HTMLButtonAttributes = $props();
</script>

<button class={['icon', kind]} aria-label={label} title={label} {...rest}><Icon name={icon} /></button>
