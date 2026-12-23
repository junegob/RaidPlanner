<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
</script>
<svelte:head><title>Something is missing – Raid Planner</title></svelte:head>
<div class="narrow card">
<h1>{page.status === 404 ? 'Not found' : 'That did not work'}</h1>
<p>{page.error?.message}</p>
<p><a href={resolve('/')}>Back to my groups</a></p>
</div>

<style>
	.narrow { display: grid; gap: 10px; margin-top: 32px; }
</style>
