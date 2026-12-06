<script lang="ts">
	import { resolve } from '$app/paths';
	/** Reiter einer Bereichsseite der IT: „Bereich“ (Personen, Frist, Zuordnung) und „Umzug“ (Checkliste) */
	let { id, current }: { id: string; current: 'bereich' | 'umzug' } = $props();
</script>

<nav class="tabs" aria-label="Bereich">
	<a
		href={resolve('/it/zustaendigkeiten/[id]', { id })}
		aria-current={current === 'bereich' ? 'page' : undefined}
	>
		Bereich
	</a>
	<a
		href={resolve('/it/zustaendigkeiten/[id]/umzug', { id })}
		aria-current={current === 'umzug' ? 'page' : undefined}
	>
		Umzug
	</a>
</nav>

<style>
	.tabs {
		display: flex;
		gap: 4px;
		border-bottom: 1px solid var(--card-border);
		margin: 4px 0 16px;
	}
	.tabs a {
		padding: 10px 14px;
		min-height: 24px;
		text-decoration: none;
		color: var(--text-muted);
		font-weight: 500;
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
	}
	.tabs a:hover {
		color: var(--text);
	}
	.tabs a[aria-current='page'] {
		color: var(--text);
		font-weight: 600;
		border-bottom-color: var(--accent);
	}
</style>
