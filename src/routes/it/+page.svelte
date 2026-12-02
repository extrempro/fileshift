<script lang="ts">
	import { resolve } from '$app/paths';
	import ScanProgress from '#lib/components/ScanProgress.svelte';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	let { data } = $props();
	const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
</script>

<svelte:head><title>Übersicht · fileshift</title></svelte:head>

<div class="head">
	<p class="muted">Stand der Laufwerke und des Umzugs</p>
	<h1>Übersicht</h1>
</div>

<ScanProgress initial={data.status} />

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

{#if data.areas.length > 0}
	<section class="card areas">
		<h2>Bereiche</h2>
		<div class="scroll">
			<table>
				<thead>
					<tr>
						<th>Bereich</th>
						<th>1 Struktur</th>
						<th>2 Dateien</th>
						<th>3 Zugriff</th>
						<th>4 Sonderfälle</th>
						<th>5 Freigabe</th>
					</tr>
				</thead>
				<tbody>
					{#each data.areas as a (a.id)}
						<tr>
							<td>
								<a href={resolve('/it/zustaendigkeiten/[id]', { id: a.id })}>
									<strong>{a.name}</strong>
								</a>
								{#if a.shared}<div class="muted small">gemeinsam</div>{/if}
							</td>
							{#each a.steps as s (s.nr)}
								<td class:okcell={s.ok}>
									<span aria-hidden="true">{s.ok ? '✓' : '○'}</span>
									<span class="visually-hidden">{s.ok ? 'fertig' : 'offen'}:</span>
									<span class="small">{s.detail}</span>
								</td>
							{/each}
							<td class:okcell={a.released}>
								{#if a.owners === 0}
									<span class="bad small">niemand verantwortlich</span>
								{:else if a.released}
									✓ <span class="small">freigegeben</span>
								{:else}
									<span class="small">{a.ownersReleased} von {a.owners} freigegeben</span>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}

<style>
	.areas {
		margin-top: 24px;
	}
	.scroll {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 14px;
		min-width: 860px;
	}
	th {
		text-align: left;
		padding: 8px 10px;
		font-size: 12px;
		color: var(--text-muted);
	}
	td {
		border-top: 1px solid var(--border);
		padding: 9px 10px;
		vertical-align: top;
	}
	.okcell {
		color: var(--ok);
	}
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
</style>
