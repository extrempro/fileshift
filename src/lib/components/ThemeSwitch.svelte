<script lang="ts">
	import { page } from '$app/state';
	let { theme }: { theme: 'auto' | 'hell' | 'dunkel' } = $props();
	const options = [
		['auto', 'Automatisch'],
		['hell', 'Hell'],
		['dunkel', 'Dunkel']
	] as const;
</script>

<form method="POST" action="/darstellung" class="switch">
	<input type="hidden" name="ziel" value={page.url.pathname} />
	<fieldset>
		<legend class="visually-hidden">Darstellung</legend>
		{#each options as [value, label] (value)}
			<button
				type="submit"
				name="darstellung"
				{value}
				aria-pressed={theme === value}
				class:on={theme === value}
			>
				{label}
			</button>
		{/each}
	</fieldset>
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
		flex: 1;
		min-height: 36px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--nav-text);
		font: 500 12px inherit;
		font-family: inherit;
		cursor: pointer;
	}
	button.on {
		background: var(--surface);
		color: var(--text);
	}
</style>
