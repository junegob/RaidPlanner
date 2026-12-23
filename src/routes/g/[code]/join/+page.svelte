<script lang="ts">
	import { enhance } from '$app/forms';
	let { data, form } = $props();
</script>

<svelte:head><title>{data.name} – Raid Planner</title><meta name="robots" content="noindex" /></svelte:head>
<h1>{data.name}</h1>
<p class="hint">Enter the join password your leader gave you. Leaders can use the leader password.</p>
<div aria-live="polite">{#if form?.problem}<p class="notice error">{form.problem}</p>{/if}</div>
<form method="POST" class="form" use:enhance>
	<label>Password <input name="password" type="password" autocomplete="off" required /></label>
	<div><button>Enter group</button></div>
</form>
