<script lang="ts">
	import PathLabel from '#lib/components/PathLabel.svelte';
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import PageGuide from '#lib/components/PageGuide.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import { resolve } from '$app/paths';
	import { formatNumber } from '#lib/findings.ts';
	let { data, form } = $props();
	const v = $derived(data.view);
	const id = $derived(v.area.id);

	const verdictLabel = {
		ok: 'umgezogen',
		failed: 'mit Fehlern',
		running: 'läuft noch',
		missing: 'kein Bericht'
	} as const;
	const verdictChip = { ok: 'done', failed: 'stop', running: 'work', missing: 'open' } as const;
	const kindLabel = {
		permanent: 'dauerhaft',
		unknown: 'unklar',
		transient: 'vorübergehend'
	} as const;
	const kindChip = { permanent: 'stop', unknown: 'wait', transient: 'work' } as const;
	const n = (value: number | null) => (value === null ? '–' : formatNumber(value));
	const when = (d: Date) =>
		new Date(d).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
</script>

<svelte:head><title>Berichte {v.area.name} · fileshift</title></svelte:head>

<a class="back" href={resolve('/it/zustaendigkeiten/[id]/umzug', { id })}>← Umzug {v.area.name}</a>

<header class="page-head">
	<div>
		<h1>Berichte und Abgleich: {v.area.name}</h1>
		<p class="lead">
			Lade die Berichte aus Migration Manager hoch. fileshift zeigt je Ordner, ob alles umgezogen
			ist, und ordnet die Fehler ein.
		</p>
	</div>
	<div class="actions">
		{#if v.complete}
			<Chip kind="done" label="alles umgezogen" />
			<a class="btn" href={resolve('/it/zustaendigkeiten/[id]/umzug', { id })}>
				Weiter in der Checkliste
			</a>
		{:else if v.rows.length > 0}
			<Chip
				kind={v.summary.failed > 0 ? 'stop' : 'wait'}
				label={`${v.summary.ok} von ${v.rows.length} umgezogen`}
			/>
		{/if}
	</div>
</header>

<PageGuide page="areaReports" href={resolve('/it/zustaendigkeiten/[id]', { id })} />

{#if data.isAdmin}
	<section class="card">
		<h2>Berichte hochladen</h2>
		<div class="uploads">
			<form
				method="POST"
				action="?/zusammenfassung"
				enctype="multipart/form-data"
				class="stack"
				use:enhance={stay}
			>
				<label>
					Zusammenfassung über alle Aufgaben
					<input type="file" name="datei" accept=".csv,text/csv" required />
					<span class="hint">
						In Migration Manager die Aufgaben des Bereichs markieren, „Zusammenfassungsbericht“
						wählen: „Aggregate Summary Report.csv“.
					</span>
				</label>
				{#if form?.summaryError}<p class="err" role="alert">{form.summaryError}</p>{/if}
				{#if form?.summaryResult}
					{@const r = form.summaryResult}
					<p class="note {r.unmatchedCount > 0 ? 'warn' : 'ok'}" role="status">
						{r.matched}
						{r.matched === 1 ? 'Aufgabe' : 'Aufgaben'} dieses Bereichs übernommen.
						{#if r.unmatchedCount > 0}
							{r.unmatchedCount} gehören nicht zu diesem Bereich, zum Beispiel: {r.unmatched.join(
								' · '
							)}
						{/if}
					</p>
				{/if}
				<button class="btn" type="submit">Zusammenfassung hochladen</button>
			</form>
			<form
				method="POST"
				action="?/fehler"
				enctype="multipart/form-data"
				class="stack"
				use:enhance={stay}
			>
				<label>
					Fehlerliste einer Aufgabe
					<input type="file" name="datei" accept=".csv,text/csv" required />
					<span class="hint">
						Aus dem Aufgabenbericht: „ItemFailureReport.csv“. Je Aufgabe einzeln hochladen; der
						jüngste Bericht ersetzt den vorigen.
					</span>
				</label>
				{#if form?.failureError}<p class="err" role="alert">{form.failureError}</p>{/if}
				{#if form?.failureResult}
					{@const r = form.failureResult}
					<p class="note {r.unmatchedCount > 0 ? 'warn' : 'ok'}" role="status">
						{r.matched}
						{r.matched === 1 ? 'Fehler' : 'Fehler'} übernommen.
						{#if r.unmatchedCount > 0}
							{r.unmatchedCount} Zeilen gehören nicht zu diesem Bereich, zum Beispiel: {r.unmatched.join(
								' · '
							)}
						{/if}
					</p>
				{/if}
				<button class="btn btn-secondary" type="submit">Fehlerliste hochladen</button>
			</form>
		</div>
	</section>
{/if}

<section class="card">
	<div class="card-head">
		<h2>Abgleich je Ordner</h2>
		<span class="muted small">
			{v.summary.ok} umgezogen · {v.summary.failed} mit Fehlern · {v.summary.running} laufen ·
			{v.summary.missing} ohne Bericht
		</span>
	</div>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th>Ordner</th>
					<th class="right">Dateien laut Scan</th>
					<th class="right">Sollten umziehen</th>
					<th class="right">Umgezogen</th>
					<th class="right">Nicht umgezogen</th>
					<th>Fehler</th>
					<th>Stand</th>
				</tr>
			</thead>
			<tbody>
				{#each v.rows as r (r.mappingId)}
					<tr>
						<td>
							<PathLabel path={r.sourcePath} sourceName={r.sourceName} />
							<div class="muted small">{r.areaName} · {r.target}</div>
						</td>
						<td class="right">{n(r.scanFiles)}</td>
						<td class="right">{n(r.task?.toMigrate ?? null)}</td>
						<td class="right">{n(r.task?.migrated ?? null)}</td>
						<td class="right" class:bad={(r.task?.notMigrated ?? 0) > 0}>
							{n(r.task?.notMigrated ?? null)}
						</td>
						<td class="small">
							{#if r.failures.permanent + r.failures.unknown + r.failures.transient === 0}
								–
							{:else}
								{#if r.failures.permanent > 0}{r.failures.permanent} dauerhaft{/if}
								{#if r.failures.unknown > 0}{r.failures.permanent > 0 ? ' · ' : ''}{r.failures
										.unknown}
									unklar{/if}
								{#if r.failures.transient > 0}
									<div class="muted">{r.failures.transient} vorübergehend</div>
								{/if}
							{/if}
						</td>
						<td>
							<Chip kind={verdictChip[r.verdict]} label={verdictLabel[r.verdict]} />
							{#if r.task}
								<div class="muted small">Bericht vom {when(r.task.importedAt)}</div>
								{#if r.task.failureReason}<div class="small">{r.task.failureReason}</div>{/if}
							{/if}
						</td>
					</tr>
				{:else}
					<tr><td colspan="7" class="muted">In diesem Bereich zieht noch kein Ordner um.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="muted small">
		„Umgezogen“ heißt: Migration Manager meldet die Aufgabe als erfolgreich und nichts als nicht
		umgezogen. Die Zahl aus dem Scan steht zum Vergleich daneben; sie kann abweichen, weil Migration
		Manager anders zählen und filtern kann.
	</p>
</section>

<section class="card">
	<div class="card-head">
		<h2>Fehler einzelner Dateien</h2>
		<span class="muted small">
			{data.failures.length === 200 ? 'die ersten 200' : data.failures.length}
		</span>
	</div>
	<p class="muted small">
		<strong>Dauerhaft:</strong> Jemand muss etwas ändern, zum Beispiel den Namen oder die Größe.
		<strong>Vorübergehend:</strong> Der nächste Lauf holt es nach, etwa wenn eine Datei gerade
		geöffnet war. <strong>Unklar:</strong> fileshift kennt die Meldung nicht; bitte selbst prüfen.
	</p>
	{#if data.failures.length > 0}
		<div class="scroll">
			<table>
				<thead><tr><th>Datei</th><th>Art</th><th>Meldung</th></tr></thead>
				<tbody>
					{#each data.failures as f (f.id)}
						<tr>
							<td>
								<span class="mono">{f.path}</span>
								<div class="muted small">{f.areaName}</div>
							</td>
							<td><Chip kind={kindChip[f.kind]} label={kindLabel[f.kind]} /></td>
							<td class="small">
								{f.message}
								{#if f.category || f.errorCode}
									<div class="muted">{[f.category, f.errorCode].filter(Boolean).join(' · ')}</div>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else}
		<p class="muted">Keine Fehler importiert.</p>
	{/if}
</section>

<style>
	.uploads {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
		gap: 24px;
	}
	td .mono {
		word-break: break-all;
	}
</style>
