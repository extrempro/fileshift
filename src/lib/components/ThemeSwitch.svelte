<script lang="ts">
	import { page } from '$app/state';
	import Icon from './Icon.svelte';
	// Darstellung wählen. `single`: nur ein Knopf, der zur nächsten Darstellung weiterschaltet
	// (für das eingeklappte Menü). `words`: Wörter statt Symbole (Bereichsansicht).
	let {
		theme,
		single = false,
		words = false
	}: { theme: 'auto' | 'hell' | 'dunkel'; single?: boolean; words?: boolean } = $props();
	const options = [
		{ value: 'auto', label: 'Automatisch', icon: 'contrast' },
		{ value: 'hell', label: 'Hell', icon: 'sun' },
		{ value: 'dunkel', label: 'Dunkel', icon: 'moon' }
	] as const;
	const current = $derived(options.find((o) => o.value === theme) ?? options[0]);
	const next = $derived(options[(options.indexOf(current) + 1) % options.length]);
</script>

<form method="POST" action="/darstellung" class="switch" class:single>
	<input type="hidden" name="ziel" value={page.url.pathname} />
	{#if single}
		<button
			type="submit"
			name="darstellung"
			value={next.value}
			title="Darstellung: {current.label}. Wechseln zu {next.label}"
			aria-label="Darstellung: {current.label}. Wechseln zu {next.label}"
		>
			<Icon name={current.icon} size={18} />
		</button>
	{:else}
		<fieldset>
			<legend class="visually-hidden">Darstellung</legend>
			{#each options as o (o.value)}
				<button
					type="submit"
					name="darstellung"
					value={o.value}
					aria-pressed={theme === o.value}
					class:on={theme === o.value}
					class:word={words}
					title={words ? undefined : `Darstellung: ${o.label}`}
					aria-label={words ? undefined : `Darstellung: ${o.label}`}
				>
					{#if words}{o.label}{:else}<Icon name={o.icon} size={16} />{/if}
				</button>
			{/each}
		</fieldset>
	{/if}
</form>

<style>
	fieldset {
		border: 0;
		margin: 0;
		padding: 2px;
		display: flex;
		gap: 2px;
		background: var(--nav-active);
		border-radius: 8px;
	}
	button {
		display: grid;
		place-items: center;
		width: 34px;
		height: 32px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--nav-text);
		cursor: pointer;
	}
	button.word {
		width: auto;
		min-height: 36px;
		padding: 0 10px;
		font: 500 12px inherit;
		font-family: inherit;
	}
	button:hover {
		color: #fff;
	}
	button.on {
		background: var(--surface);
		color: var(--text);
	}
	.single button {
		width: 36px;
		height: 36px;
		border: 1px solid #3d4450;
		border-radius: 8px;
	}
	.single button:hover {
		background: var(--nav-active);
	}
</style>
