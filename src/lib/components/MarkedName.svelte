<script lang="ts">
	import { markName } from '#lib/path-display.ts';
	// Name eines Ordners oder einer Datei mit markierter Problemstelle: unerlaubte Zeichen rot,
	// störende Leerzeichen als sichtbares Zeichen.
	let { name, rule = '' }: { name: string; rule?: string } = $props();
	const parts = $derived(markName(name, rule));
</script>

<span class="name">
	{#each parts as p, i (i)}{#if p.kind === 'plain'}{p.text}{:else if p.kind === 'bad'}<mark
				class="bad"
			>
				<span class="visually-hidden"> unerlaubtes Zeichen: </span>{p.text}
			</mark>{:else}<mark class="space" title="Leerzeichen">
				<span class="visually-hidden">
					{p.text.length === 1 ? ' Leerzeichen ' : ` ${p.text.length} Leerzeichen `}
				</span><span aria-hidden="true">{'␣'.repeat(p.text.length)}</span>
			</mark>{/if}{/each}
</span>

<style>
	.name {
		overflow-wrap: break-word;
		min-width: 0;
	}
	mark {
		border-radius: 3px;
		padding: 0 3px;
		background: var(--danger-soft);
		color: var(--danger);
		font-weight: 600;
	}
	.space {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		padding: 0 2px;
	}
</style>
