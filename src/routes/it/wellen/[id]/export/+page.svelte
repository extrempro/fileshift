<script lang="ts">
	import Chip from '#lib/components/Chip.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { resolve } from '$app/paths';
	let { data, form } = $props();
	const p = $derived(data.plan);
	const open = $derived(p.rows.filter((r) => r.problems.length > 0).length);
	const id = $derived(p.wave.id);
</script>

<svelte:head><title>Export {p.wave.name} · fileshift</title></svelte:head>

<a class="back" href={resolve('/it/wellen')}>← Wellen</a>

<header class="page-head">
	<div>
		<h1>Export für Migration Manager: {p.wave.name}</h1>
		<p class="lead">
			Eine Zeile je zugeordnetem Ordner: Quellordner auf dem Laufwerk, Site, Bibliothek und Ordner
			am Ziel. Die Datei lädst du in Migration Manager unter „Massen-Upload“ hoch.
		</p>
	</div>
	<div class="actions">
		{#if p.ready}
			<a
				class="btn"
				href={resolve('/it/wellen/[id]/export/csv', { id })}
				download
				data-sveltekit-reload
			>
				<Icon name="download" size={16} /> Datei herunterladen
			</a>
		{:else}
			<Chip kind="stop" label="Export gesperrt" />
		{/if}
	</div>
</header>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}

{#if p.rows.length === 0}
	<p class="note warn">
		In dieser Welle gibt es noch keine Ordner, die umziehen. Ordne der Welle Bereiche zu und den
		Bereichen Ordner.
	</p>
{:else if !p.ready}
	<p class="note warn" role="status">
		{open} von {p.rows.length}
		{p.rows.length === 1 ? 'Zeile ist' : 'Zeilen sind'} noch nicht bereit. Exportiert wird erst, wenn
		alle bereit sind, damit keine halbe Welle in Migration Manager landet.
	</p>
{/if}

<section class="card">
	<div class="card-head">
		<h2>Zeilen der Datei</h2>
		<span class="muted small">{p.rows.length - open} von {p.rows.length} bereit</span>
	</div>
	<div class="scroll">
		<table>
			<thead>
				<tr><th>Bereich</th><th>Quellordner</th><th>Ziel</th><th>Stand</th></tr>
			</thead>
			<tbody>
				{#each p.rows as r (r.mappingId)}
					<tr>
						<td>{r.areaName}</td>
						<td class="mono">{r.source}</td>
						<td>
							{r.target}
							{#if r.site}
								<div class="muted small mono">
									{r.site} · {p.library} · {r.folder || '(oberste Ebene)'}
								</div>
							{/if}
						</td>
						<td>
							{#if r.problems.length === 0}
								<Chip kind="done" label="bereit" />
							{:else}
								<Chip kind="stop" label="gesperrt" />
								<ul class="problems">
									{#each r.problems as problem (problem)}<li>{problem}</li>{/each}
								</ul>
							{/if}
						</td>
					</tr>
				{:else}
					<tr><td colspan="4" class="muted">Keine Zeilen.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section class="card">
	<h2>Name der Bibliothek</h2>
	<p class="muted small">
		Migration Manager erwartet in der fünften Spalte den Namen der Dokumentbibliothek, so wie er in
		SharePoint angezeigt wird, nicht den Teil der Adresse. In neuen Teams heißt sie je nach Sprache
		der Site meist „Documents“ oder „Dokumente“. Prüfe den Namen mit dem Scan-Lauf in Migration
		Manager, bevor du kopierst.
	</p>
	<form method="POST" action="?/bibliothek" class="inline">
		<label>
			Bibliothek
			<input
				type="text"
				name="library"
				maxlength="100"
				required
				disabled={!data.isAdmin}
				value={form?.library ?? p.library}
				aria-invalid={form?.libraryError ? 'true' : undefined}
				aria-describedby={form?.libraryError ? 'e-library' : undefined}
			/>
		</label>
		{#if data.isAdmin}<button class="btn btn-secondary" type="submit">Speichern</button>{/if}
	</form>
	{#if form?.libraryError}<p class="err" id="e-library" role="alert">{form.libraryError}</p>{/if}
</section>

{#if p.skipped.length > 0}
	<section class="card">
		<h2>Nicht in der Datei</h2>
		<p class="muted small">Diese Ordner ziehen nicht um und werden nicht kopiert.</p>
		<div class="scroll">
			<table>
				<thead><tr><th>Bereich</th><th>Ordner</th><th>Grund</th></tr></thead>
				<tbody>
					{#each p.skipped as s (s.sourceName + '/' + s.sourcePath)}
						<tr>
							<td>{s.areaName}</td>
							<td class="mono">{s.sourceName} / {s.sourcePath}</td>
							<td>{s.reason}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}

<section class="card">
	<div class="card-head">
		<h2>Nacharbeit am Ziel</h2>
		{#if data.leftoverCount > 0}
			<Chip
				kind="wait"
				label={`${data.leftoverCount} ${data.leftoverCount === 1 ? 'Eintrag' : 'Einträge'}`}
			/>
		{:else}
			<Chip kind="done" label="nichts" />
		{/if}
	</div>
	<p>
		Migration Manager kopiert jeden Ordner vollständig und kann einzelne Unterordner oder Dateien
		nicht auslassen. Was nicht an dieses Ziel gehört, wird deshalb mitkopiert und muss dort wieder
		entfernt werden, bevor die Mitglieder am Stichtag Zugriff bekommen.
	</p>
	{#if data.leftoverCount > 0}
		<p class="muted small">
			{data.leftoverFolders}
			Ordner mit eigenem Ziel oder Verbleib, {data.leftoverCount - data.leftoverFolders} einzelne Dateien
			aus Schritt 4.
			{#if data.leftoverCount > p.leftovers.length}Gezeigt sind die ersten {p.leftovers
					.length}.{/if}
		</p>
		<div class="scroll">
			<table>
				<thead><tr><th>Auf dem Laufwerk</th><th>Grund</th><th>Liegt am Ziel unter</th></tr></thead>
				<tbody>
					{#each p.leftovers as l (l.site + '/' + l.targetPath + '/' + l.reason)}
						<tr>
							<td class="mono">{l.path}</td>
							<td>{l.reason}</td>
							<td class="mono small">{l.site} · {l.targetPath}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p>
			<a href={resolve('/it/wellen/[id]/export/nacharbeit', { id })} download data-sveltekit-reload>
				Ganze Liste herunterladen
			</a>
		</p>
	{/if}
	<p class="muted small">
		Systemdateien, temporäre Dateien und Verknüpfungen, die fileshift automatisch ausschließt, lässt
		Migration Manager nur über seine eigenen Einstellungen aus (versteckte Dateien, Dateiendungen).
		Berechtigungen der Freigabe werden nicht übernommen: Schalte in den Einstellungen von Migration
		Manager die Übernahme der Berechtigungen der Dateifreigabe aus.
	</p>
</section>

<style>
	.problems {
		margin: 6px 0 0;
		padding-left: 18px;
		font-size: 13px;
	}
	td.mono {
		word-break: break-all;
	}
</style>
