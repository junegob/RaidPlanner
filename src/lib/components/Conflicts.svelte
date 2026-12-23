<script lang="ts">
	import { resolve } from '$app/paths';
	import { describeDate, describeInstant } from '#lib/time.ts';
	let { conflicts }: { conflicts: { instant: number; timezone: string; groups: { code: string; name: string }[] }[] } = $props();
</script>

{#each conflicts as c (c.groups.map((g) => g.code).join() + c.instant)}
	<p class="notice warn">
		You have two raids at the same time on {describeInstant(c.instant, c.timezone)} ({describeDate(c.instant, c.timezone)}):
		<a href={resolve('/g/[code]', { code: c.groups[0].code })}>{c.groups[0].name}</a> and
		<a href={resolve('/g/[code]', { code: c.groups[1].code })}>{c.groups[1].name}</a>.
	</p>
{/each}
