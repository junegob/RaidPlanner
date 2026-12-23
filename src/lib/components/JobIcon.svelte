<script lang="ts">
	import { jobName } from '#lib/jobs.ts';
	const icons = import.meta.glob<string>('../icons/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
	/** `label` is for places where the job is not also written next to the icon. */
	let { job, size = 24, label = false }: { job: string; size?: number; label?: boolean } = $props();
</script>

<img src={icons[`../icons/${job}.webp`]} width={size} height={size} alt={label ? jobName(job) : ''} title={label ? jobName(job) : undefined} />

<style>
	img { border-radius: 15%; }
</style>
