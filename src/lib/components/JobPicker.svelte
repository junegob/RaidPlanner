<script lang="ts">
	import IconButton from './IconButton.svelte';
	import JobIcon from './JobIcon.svelte';
	import { JOBS, ROLES, jobName } from '#lib/jobs.ts';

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
				<button type="button" class="pick" aria-pressed={jobs.includes(job.id)} aria-label={job.name} onclick={() => toggle(job.id)}><JobIcon job={job.id} size={28} /><span>{job.name}</span></button>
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
				class={{ dragged: dragged === id }}
				ondragstart={(e) => { dragged = id; e.dataTransfer?.setData('text/plain', id); }}
				ondragend={() => (dragged = null)}
				ondragover={(e) => { if (dragged) { e.preventDefault(); if (dragged !== id) place(dragged, i); } }}
				ondrop={(e) => e.preventDefault()}
			>
				<span class="rank">{i + 1}</span>
				<JobIcon job={id} size={28} />
				<span class="name">{jobName(id)}</span>
				<IconButton type="button" class="quiet" icon="up" disabled={i === 0} label="Move {jobName(id)} up" onclick={() => place(id, i - 1)} />
				<IconButton type="button" class="quiet" icon="down" disabled={i === jobs.length - 1} label="Move {jobName(id)} down" onclick={() => place(id, i + 1)} />
				<IconButton type="button" class="quiet" icon="cross" label="Remove {jobName(id)}" onclick={() => toggle(id)} />
			</li>
		{/each}
	</ol>
{:else}
	<p class="hint">Pick every job you are willing to play.</p>
{/if}
<p class="visually-hidden" aria-live="polite">{announcement}</p>

<style>
	.roles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 16px; }
	fieldset { border: 0; display: grid; align-content: start; gap: 3px; min-width: 0; }
	legend { margin-bottom: 4px; font-size: 14px; font-weight: 600; color: var(--muted); }
	.pick { display: flex; align-items: center; gap: 10px; padding: 5px 10px 5px 6px; background: none; color: var(--muted); font-weight: 400; justify-content: start; text-align: left; white-space: normal; }
	.pick :global(img) { opacity: 0.45; filter: grayscale(1); }
	.pick[aria-pressed='true'] { background: var(--tint); color: var(--text); font-weight: 600; }
	.pick[aria-pressed='true'] :global(img) { opacity: 1; filter: none; }
	.hint { margin: 16px 0 8px; }
	ol { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 270px), 1fr)); gap: 6px; }
	li { display: flex; align-items: center; gap: 10px; padding: 3px 4px 3px 12px; border: 1px solid var(--line); border-radius: 8px; cursor: grab; }
	li.dragged { opacity: 0.45; }
	li :global(.icon) { margin-left: -8px; }
	@media (pointer: fine) { li :global(.icon) { width: 32px; margin-left: -4px; } }
	.rank { min-width: 16px; color: var(--muted); font-variant-numeric: tabular-nums; }
	.name { flex: 1; font-weight: 600; }
	@media (max-width: 1000px) { .roles { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
	@media (max-width: 640px) { .roles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 8px; } }
</style>
