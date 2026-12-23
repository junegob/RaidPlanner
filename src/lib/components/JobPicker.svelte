<script lang="ts">
	import { JOBS, ROLES, jobName, jobRole } from '#lib/jobs.ts';

	let { jobs = $bindable() }: { jobs: string[] } = $props();
	let dragged = $state<string | null>(null);
	let announcement = $state('');

	function toggle(id: string) {
		jobs = jobs.includes(id) ? jobs.filter((j) => j !== id) : [...jobs, id];
	}
	function place(id: string, to: number) {
		if (to < 0 || to >= jobs.length) return;
		const rest = jobs.filter((j) => j !== id);
		rest.splice(to, 0, id);
		jobs = rest;
		announcement = `${jobName(id)} is now number ${to + 1}`;
	}
</script>

<input type="hidden" name="jobs" value={jobs.join(',')} />
<div class="roles">
	{#each ROLES as role (role.id)}
		<fieldset>
			<legend>{role.name}</legend>
			{#each JOBS.filter((j) => j.role === role.id) as job (job.id)}
				<button type="button" class="job {role.id}" aria-pressed={jobs.includes(job.id)} title={job.name} aria-label={job.name} onclick={() => toggle(job.id)}>{job.id}</button>
			{/each}
		</fieldset>
	{/each}
</div>

{#if jobs.length}
	<p class="hint">Favourite first. Drag to reorder, or use the arrows.</p>
	<ol>
		{#each jobs as id, i (id)}
			<li
				draggable="true"
				class={[jobRole(id), { dragged: dragged === id }]}
				ondragstart={(e) => { dragged = id; e.dataTransfer?.setData('text/plain', id); }}
				ondragend={() => (dragged = null)}
				ondragover={(e) => { if (dragged) { e.preventDefault(); if (dragged !== id) place(dragged, i); } }}
				ondrop={(e) => e.preventDefault()}
			>
				<span class="rank">{i + 1}</span>
				<span class="name">{jobName(id)}</span>
				<button type="button" class="small" disabled={i === 0} aria-label="Move {jobName(id)} up" onclick={() => place(id, i - 1)}>↑</button>
				<button type="button" class="small" disabled={i === jobs.length - 1} aria-label="Move {jobName(id)} down" onclick={() => place(id, i + 1)}>↓</button>
				<button type="button" class="small" aria-label="Remove {jobName(id)}" onclick={() => toggle(id)}>×</button>
			</li>
		{/each}
	</ol>
{:else}
	<p class="hint">Pick every job you are willing to play.</p>
{/if}
<p class="visually-hidden" aria-live="polite">{announcement}</p>

<style>
	.roles { display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; }
	fieldset { border: 0; display: flex; flex-wrap: wrap; gap: 0.35rem; }
	legend { font-size: 0.9rem; color: var(--muted); margin-bottom: 0.2rem; }
	.job { min-width: 3.4rem; padding: 0.4rem 0.5rem; background: none; color: var(--role); border: 2px solid var(--role); }
	.job[aria-pressed='true'] { background: var(--role); color: var(--bg); }
	ol { list-style: none; display: grid; gap: 0.35rem; max-width: 26rem; }
	li { display: flex; align-items: center; gap: 0.4rem; padding: 0.3rem 0.4rem 0.3rem 0.7rem; background: var(--panel); border-left: 4px solid var(--role); border-radius: 4px; cursor: grab; }
	li.dragged { opacity: 0.5; }
	.rank { color: var(--muted); min-width: 1.4rem; }
	.name { flex: 1; }
</style>
