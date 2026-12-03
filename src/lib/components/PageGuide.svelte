<script lang="ts">
	// Hinweisbox der IT-Seiten: was hier zu tun ist, wann es fertig ist, wohin es danach geht.
	import { IT_GUIDE, type ItPage } from '#lib/it-help.ts';
	let { page, href }: { page: ItPage; href: string } = $props();
	const g = $derived(IT_GUIDE[page]);
</script>

<section class="pguide" aria-label="Was hier zu tun ist">
	<dl>
		<div>
			<dt>Was du hier tust</dt>
			<dd>{g.task}</dd>
		</div>
		<div>
			<dt>Fertig, wenn</dt>
			<dd>{g.doneWhen}</dd>
		</div>
		<div>
			<dt>Danach</dt>
			<dd>
				{g.then}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- die Seite übergibt eine mit resolve() gebaute Adresse -->
				<a {href}>{g.targetLabel}</a>
			</dd>
		</div>
	</dl>
</section>

<style>
	.pguide {
		background: var(--info-soft);
		border: 1px solid var(--info-border);
		border-left-width: 4px;
		border-radius: var(--radius);
		padding: 12px 18px;
	}
	dl {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
		gap: 10px 28px;
		margin: 0;
	}
	dt {
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--info-text);
		margin-bottom: 2px;
	}
	dd {
		margin: 0;
		font-size: 14px;
		line-height: 1.45;
	}
	dd a {
		white-space: nowrap;
		font-weight: 600;
	}
</style>
