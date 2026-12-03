<script lang="ts">
	import Icon from './Icon.svelte';
	import { STEP_HELP, type AreaStep, type Guide } from '#lib/area-help.ts';
	// Die Führung durch die Schritte: was hier zu tun ist, woran man „fertig“ erkennt
	// und wohin es danach geht. Die Adressen baut die Seite mit resolve().
	let { guide, hrefs }: { guide: Guide; hrefs: Record<AreaStep, string> } = $props();
	const next = $derived(guide.next);
</script>

<section class="guide {guide.state}" aria-label="Was hier zu tun ist">
	<div class="body">
		<p class="eyebrow">
			{#if guide.state === 'done' || guide.state === 'released'}<Icon name="check" size={14} />{/if}
			{guide.eyebrow}
		</p>
		<p class="title">{guide.title}</p>
		<p class="text">{guide.text}</p>
		{#if guide.detail}<p class="stand"><strong>Stand:</strong> {guide.detail}</p>{/if}
	</div>
	{#if next && guide.nextPrimary}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- die Seite übergibt mit resolve() gebaute Adressen -->
		<a class="btn" href={hrefs[next]}>
			Weiter mit Schritt {next}: {STEP_HELP[next].label}
			<Icon name="arrow" size={16} />
		</a>
	{/if}
</section>

<style>
	.guide {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 24px;
		align-items: center;
		justify-content: space-between;
		background: var(--info-soft);
		border: 1px solid var(--info-border);
		border-left-width: 4px;
		border-radius: var(--radius);
		padding: 14px 18px;
	}
	.guide.done,
	.guide.released {
		background: var(--ok-soft);
		border-color: var(--ok);
	}
	.guide.blocked {
		background: var(--warn-soft);
		border-color: var(--warn);
	}
	.body {
		flex: 1 1 320px;
	}
	p {
		margin: 0;
		max-width: 75ch;
	}
	.eyebrow {
		display: flex;
		gap: 6px;
		align-items: center;
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--info-text);
	}
	.done .eyebrow,
	.released .eyebrow {
		color: var(--ok);
	}
	.blocked .eyebrow {
		color: var(--warn);
	}
	.title {
		font-size: 17px;
		font-weight: 600;
		margin: 2px 0 4px;
	}
	.stand {
		margin-top: 6px;
		font-size: 14px;
	}
</style>
