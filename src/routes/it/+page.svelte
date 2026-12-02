<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	let { data } = $props();
	const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
</script>

<svelte:head><title>Übersicht · fileshift</title></svelte:head>

<div class="head">
	<p class="muted">Stand der Laufwerke und des Umzugs</p>
	<h1>Übersicht</h1>
</div>

{#if data.pending}<p class="note" role="status">Gerade läuft ein Scan.</p>{/if}

{#if data.scan}
	<div class="grid">
		<div class="card">
			<div class="muted">Dateien</div>
			<div class="num">{formatNumber(data.scan.stats.files ?? 0)}</div>
			<div class="muted small">
				{formatBytes(data.scan.stats.bytes ?? 0)} in {data.counts.sources} Quellen
			</div>
		</div>
		<div class="card">
			<div class="muted">Blocker offen</div>
			<div class="num bad">{formatNumber(data.scan.numbers.blockerOpen)}</div>
			<div class="muted small">von {formatNumber(data.scan.numbers.blocker)} Blockern</div>
		</div>
		<div class="card">
			<div class="muted">Warnungen</div>
			<div class="num">{formatNumber(data.scan.numbers.warning)}</div>
		</div>
		<div class="card">
			<div class="muted">Bereiche</div>
			<div class="num">{data.counts.areas}</div>
		</div>
	</div>
	<p class="muted small">
		Letzter Scan: {dateTime.format(data.scan.startedAt)} ·
		<a href={resolve('/it/pruefbericht')}>Zum Prüfbericht</a>
	</p>
{:else}
	<div class="card empty">
		<h2>Noch kein Scan</h2>
		<p class="muted">
			{#if data.counts.sources === 0}
				Richte zuerst unter <a href={resolve('/it/quellen')}>Quellen</a> eine Freigabe ein.
			{:else}
				Starte den ersten Scan im <a href={resolve('/it/pruefbericht')}>Prüfbericht</a>.
			{/if}
		</p>
	</div>
{/if}

<style>
	.head {
		margin-bottom: 24px;
	}
	.head p {
		margin: 0 0 4px;
		font-size: 13px;
	}
	.small {
		font-size: 13px;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 16px;
		margin-bottom: 16px;
	}
	.num {
		font-size: 30px;
		font-weight: 700;
		margin: 6px 0 4px;
	}
	.bad {
		color: var(--danger);
	}
	.empty p {
		margin: 8px 0 0;
	}
	.note {
		background: var(--accent-soft);
		border-radius: 8px;
		padding: 10px 14px;
		margin: 0 0 16px;
	}
</style>
