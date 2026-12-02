<script lang="ts">
	import Icon from './Icon.svelte';
	import { STEP_HELP, type AreaStep } from '#lib/area-help.ts';
	// „Warum fragen wir das?“: wozu der Schritt dient und was mit der Antwort geschieht.
	let { step }: { step: AreaStep } = $props();
	const help = $derived(STEP_HELP[step]);
</script>

<details class="why">
	<summary><Icon name="bulb" size={16} /> Warum fragen wir das, und was passiert danach?</summary>
	<dl>
		<div>
			<dt>Warum</dt>
			<dd>{help.why}</dd>
		</div>
		<div>
			<dt>Was danach passiert</dt>
			<dd>{help.then}</dd>
		</div>
	</dl>
</details>

<style>
	.why {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		padding: 0 16px;
	}
	summary {
		gap: 8px;
		font-size: 14px;
	}
	dl {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 12px 24px;
		margin: 0 0 14px;
	}
	dt {
		font-size: 12px;
		font-weight: 600;
		color: var(--text-muted);
	}
	dd {
		margin: 2px 0 0;
		max-width: 60ch;
	}
</style>
