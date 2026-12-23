<script lang="ts">
	let { label, name, hint = '', min, shown = false, required = true }: { label: string; name: string; hint?: string; min: number; shown?: boolean; required?: boolean } = $props();
	let value = $state('');
	// A suggestion is shown, because it has to be copied or written down.
	let suggestion = $state('');
	const suggested = $derived(value !== '' && value === suggestion);

	// Without letters and digits that look alike.
	const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	async function suggest() {
		const text = Array.from(crypto.getRandomValues(new Uint32Array(12)), (n) => letters[n % letters.length]).join('');
		value = suggestion = text.match(/.{4}/g)!.join('-');
		clearTimeout(timer);
		try {
			await navigator.clipboard.writeText(value);
			copied = true;
			timer = setTimeout(() => (copied = false), 3000);
		} catch {
			// The browser did not allow it. The password is shown, so it can still be copied by hand.
			copied = false;
		}
	}
</script>

<div class="field">
	<label>{label} {#if hint}<span>{hint}</span>{/if}<input {name} type={shown || suggested ? 'text' : 'password'} autocomplete={shown ? 'off' : 'new-password'} {required} minlength={min} maxlength="200" bind:value /></label>
	<button type="button" onclick={suggest} aria-label="Suggest a password" title="Suggest a password and copy it">{copied ? 'Copied' : 'Suggest'}</button>
</div>
<p class="visually-hidden" role="status">{suggested ? `Suggested password: ${value}${copied ? ', copied' : ''}` : ''}</p>

<style>
	.field { display: flex; align-items: end; gap: 8px; }
	label { flex: 1; min-width: 0; }
	button { min-width: 92px; min-height: 40px; }
	p { margin: 0; }
</style>
