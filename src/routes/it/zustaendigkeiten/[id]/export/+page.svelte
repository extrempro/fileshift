<script lang="ts">
	import PathLabel from '#lib/components/PathLabel.svelte';
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import PageGuide from '#lib/components/PageGuide.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { resolve } from '$app/paths';
	let { data, form } = $props();
	const p = $derived(data.plan);
	const open = $derived(p.rows.filter((r) => r.problems.length > 0).length);
	const id = $derived(p.area.id);
	const when = (d: Date | null) =>
		d ? new Date(d).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '';
	const cleanupLabel = {
		found: 'gefunden',
		deleted: 'entfernt',
		missing: 'nicht am Ziel',
		conflict: 'von Hand prüfen',
		foreign: 'fremde Site',
		error: 'Fehler',
		later: 'später'
	} as const;
	const cleanupChip = {
		found: 'wait',
		deleted: 'done',
		missing: 'open',
		conflict: 'stop',
		foreign: 'stop',
		error: 'stop',
		later: 'open'
	} as const;
</script>

<svelte:head><title>Export {p.area.name} · fileshift</title></svelte:head>

<a class="back" href={resolve('/it/zustaendigkeiten/[id]/umzug', { id })}>← Umzug {p.area.name}</a>

<header class="page-head">
	<div>
		<h1>Export für Migration Manager: {p.area.name}</h1>
		<p class="lead">
			Eine Zeile je zugeordnetem Ordner: Quellordner auf dem Laufwerk, Site, Bibliothek und Ordner
			am Ziel. Die Datei lädst du in Migration Manager unter „Massen-Upload“ hoch.
		</p>
	</div>
	<div class="actions">
		{#if !data.isAdmin}
			<Chip kind="wait" label="Herunterladen: nur IT-Verwaltung" />
		{:else if p.ready && data.staleScan}
			<Chip kind="stop" label="Scan zu alt" />
		{:else if p.ready && !data.changes?.snapshot}
			<a
				class="btn"
				href={resolve('/it/zustaendigkeiten/[id]/export/csv', { id })}
				download
				data-sveltekit-reload
			>
				<Icon name="download" size={16} /> Datei herunterladen
			</a>
		{:else if p.ready}
			<form
				method="GET"
				action={resolve('/it/zustaendigkeiten/[id]/export/csv', { id })}
				data-sveltekit-reload
				class="again"
			>
				<p class="small">
					Schon heruntergeladen am {when(data.changes!.snapshot!.createdAt)}. Für Änderungen nimm
					die Zusatzliste unten; die ganze Liste ein zweites Mal hochgeladen ergibt doppelte
					Aufgaben.
				</p>
				<label class="check">
					<input type="checkbox" name="nochmal" value="1" required />
					Trotzdem die ganze Liste noch einmal (zum Beispiel für ein neues Projekt in Migration Manager)
				</label>
				<button class="btn btn-secondary" type="submit">
					<Icon name="download" size={16} /> Ganze Liste herunterladen
				</button>
			</form>
		{:else}
			<Chip kind="stop" label="Export gesperrt" />
		{/if}
	</div>
</header>

<PageGuide page="areaExport" href={resolve('/it/zustaendigkeiten/[id]', { id })} />

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
{#if p.storageProblem}
	<p class="note bad" role="status">
		{p.storageProblem} Schaff Platz, erhöhe das Kontingent oder ordne große Ordner einem Archiv oder der
		neuen Ablage zu.
	</p>
{/if}

{#if p.ready && data.staleScan}
	<p class="note warn" role="status">
		{data.staleScan}
		<a href={resolve('/it/pruefbericht')}>Zum Prüfbericht</a>
	</p>
{/if}

{#if p.rows.length === 0}
	<p class="note warn">
		In diesem Bereich gibt es noch keine Ordner, die umziehen. Ordne dem Bereich Ordner zu und den
		Bereichen Ordner.
	</p>
{:else if !p.ready}
	<p class="note warn" role="status">
		{open} von {p.rows.length}
		{p.rows.length === 1 ? 'Zeile ist' : 'Zeilen sind'} noch nicht bereit. Exportiert wird erst, wenn
		alle bereit sind, damit kein halber Bereich in Migration Manager landet.
	</p>
{/if}

{#if data.changes}
	{@const c = data.changes}
	{@const d = c.diff}
	<section class="card" id="seit-export">
		<div class="card-head">
			<h2>Seit dem letzten Export</h2>
			{#if c.snapshot}
				<span class="muted small">
					{c.snapshot.kind === 'delta' ? 'Zusatzliste' : 'Datei'} vom {when(c.snapshot.createdAt)}
				</span>
			{/if}
		</div>
		{#if !c.snapshot}
			<p class="muted">
				Noch nicht exportiert. Beim Herunterladen merkt sich fileshift die Zeilen, damit du am Tag
				des Umzugs siehst, was sich seitdem geändert hat.
			</p>
		{:else}
			<p class="small">
				Vor dem letzten Lauf am Tag des Umzugs: erst den Schreibschutz setzen, dann neu scannen,
				dann hier vergleichen. Neue Dateien und Unterordner in Ordnern der Liste nimmt der letzte
				Lauf von selbst mit; eine Zusatzliste brauchen nur neue oder geänderte Zeilen.
			</p>
			{#if c.scanBeforeLock}
				<p class="note warn" role="status">
					Der letzte Scan ist älter als der Schreibschutz. Starte einen neuen Scan, damit der
					Vergleich den endgültigen Stand zeigt.
				</p>
			{/if}
			{#if d.added.length + d.changed.length + d.removed.length === 0 && c.newFolders.length === 0}
				<p class="note ok">Keine Änderungen. Der letzte Lauf braucht keine neue Liste.</p>
			{/if}
			{#if c.newFolders.length > 0}
				<h3>Neue Ordner ohne Zuordnung</h3>
				<p class="muted small">
					Seit dem Export entstanden und unter keiner Zeile: Sie zögen nicht mit um. Ordne sie unter
					„Bereiche einrichten“ zu oder schließ sie bewusst aus.
				</p>
				<ul class="plain">
					{#each c.newFolders as f (f.sourceName + f.path)}
						<li><PathLabel path={f.path} sourceName={f.sourceName} kind="folder" /></li>
					{/each}
				</ul>
				{#if c.moreNewFolders}<p class="muted small">Es gibt weitere.</p>{/if}
			{/if}
			{#if d.added.length > 0}
				<h3>Neu ({d.added.length})</h3>
				<ul class="plain">
					{#each d.added as r (r.source)}
						<li>
							<span class="mono">{r.source}</span> →
							<span class="mono small">{r.site} · {r.folder || '(oberste Ebene)'}</span>
						</li>
					{/each}
				</ul>
			{/if}
			{#if d.changed.length > 0}
				<h3>Anderes Ziel ({d.changed.length})</h3>
				<p class="muted small">
					Die alte Aufgabe in Migration Manager löschen; die neue kommt mit der Zusatzliste.
				</p>
				<ul class="plain">
					{#each d.changed as ch (ch.after.source)}
						<li>
							<span class="mono">{ch.after.source}</span><br />
							<span class="muted small mono">
								vorher {ch.before.site} · {ch.before.folder || '(oberste Ebene)'}
							</span><br />
							<span class="small mono">
								jetzt {ch.after.site} · {ch.after.folder || '(oberste Ebene)'}
							</span>
						</li>
					{/each}
				</ul>
			{/if}
			{#if d.removed.length > 0}
				<h3>Weggefallen ({d.removed.length})</h3>
				<p class="muted small">
					Diese Quellen stehen nicht mehr in der Liste. Lösch ihre Aufgaben in Migration Manager,
					sonst laufen sie beim letzten Lauf mit.
				</p>
				<ul class="plain">
					{#each d.removed as r (r.source)}<li class="mono">{r.source}</li>{/each}
				</ul>
			{/if}
			{#if form?.diffError}<p class="err" role="alert">{form.diffError}</p>{/if}
			<div class="row-actions">
				{#if c.deltaReady && data.isAdmin}
					<a
						class="btn"
						href={resolve('/it/zustaendigkeiten/[id]/export/zusatz', { id })}
						download
						data-sveltekit-reload
					>
						<Icon name="download" size={16} /> Zusatzliste herunterladen ({d.added.length +
							d.changed.length})
					</a>
				{:else if d.added.length + d.changed.length > 0}
					<Chip kind="stop" label="Zusatzliste gesperrt, solange Zeilen nicht bereit sind" />
				{/if}
				{#if data.isAdmin && d.removed.length > 0 && d.added.length + d.changed.length === 0}
					<form method="POST" action="?/abgeglichen" use:enhance={stay}>
						<button class="btn btn-secondary" type="submit">
							Aufgaben in Migration Manager gelöscht
						</button>
					</form>
				{/if}
			</div>
		{/if}
	</section>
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
	<form method="POST" action="?/bibliothek" class="inline" use:enhance={stay}>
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
							<td><PathLabel path={s.sourcePath} sourceName={s.sourceName} /></td>
							<td>{s.reason}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}

<section class="card" id="nacharbeit">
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
		nicht auslassen. Was nicht an dieses Ziel gehört, wird deshalb mitkopiert. Außerdem löscht
		Migration Manager am Ziel nichts: Was der Bereich seit der ersten Kopie gelöscht, umbenannt oder
		verschoben hat, liegt dort noch in der alten Form. Beides wird nach dem letzten Lauf entfernt,
		bevor die Mitglieder Zugriff bekommen.
	</p>
	<p class="muted small">
		{#if data.baseline}
			Dateiliste von der ersten Kopie: Scan vom {when(
				data.baseline.scannedAt ?? data.baseline.createdAt
			)}{#if data.baseline.lastScannedAt && data.baseline.lastScanId !== data.baseline.scanId},
				zuletzt ergänzt mit dem Scan vom {when(data.baseline.lastScannedAt)}{/if},
			{data.baseline.entries.toLocaleString('de-DE')} Ordner und Dateien. Jeder weitere Export ergänzt
			sie aus dem letzten Scan.
		{:else}
			Die Dateiliste von der ersten Kopie hält fileshift beim ersten Herunterladen der Liste fest.
		{/if}
		{#if p.baselineTruncated}
			Es gibt mehr Abweichungen, als auf einmal gezeigt werden; nach dem Entfernen kommen die
			nächsten.
		{/if}
	</p>
	{#if data.baselineGap}<p class="note warn small">{data.baselineGap}</p>{/if}
	{#if data.isAdmin && data.canExtend}
		<form method="POST" action="?/dateiliste" use:enhance={stay}>
			<button class="btn btn-secondary" type="submit">
				Dateiliste mit dem letzten Scan ergänzen
			</button>
		</form>
	{/if}
	{#if data.leftoverCount > 0}
		<p class="muted small">
			{data.leftoverFolders}
			Ordner, {data.leftoverCount - data.leftoverFolders} einzelne Dateien.
			{#if data.leftoverCount > p.leftovers.length}Gezeigt sind die ersten {p.leftovers
					.length}.{/if}
		</p>
		<div class="scroll">
			<table>
				<thead><tr><th>Auf dem Laufwerk</th><th>Grund</th><th>Liegt am Ziel unter</th></tr></thead>
				<tbody>
					{#each p.leftovers as l (l.site + '/' + l.targetPath + '/' + l.reason)}
						<tr>
							<td><PathLabel path={l.path} kind={l.kind} /></td>
							<td>{l.reason}</td>
							<td class="mono small">{l.site} · {l.targetPath}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p>
			<a
				href={resolve('/it/zustaendigkeiten/[id]/export/nacharbeit', { id })}
				download
				data-sveltekit-reload
			>
				Ganze Liste herunterladen
			</a>
		</p>
	{/if}
	{#if data.leftoverCount > 0 && data.isAdmin}
		<div class="cleanup">
			<h3>Am Ziel entfernen</h3>
			<p class="muted small">
				fileshift sieht in SharePoint nach, was davon am Ziel liegt, und entfernt es auf deinen
				Wunsch. Entferntes landet im Papierkorb der Site. Nichts wird entfernt, wo auch das Ziel
				einer anderen Zeile liegt{data.leftoverConflicts > 0
					? ` (${data.leftoverConflicts} ${data.leftoverConflicts === 1 ? 'Eintrag' : 'Einträge'}: von Hand prüfen)`
					: ''}, und nichts in Sites, die fileshift nicht angelegt hat. Die App braucht dafür
				Schreibzugriff auf die Sites.
			</p>
			<div class="buttons">
				<form method="POST" action="?/nachsehen" use:enhance={stay}>
					<button class="btn btn-secondary" type="submit">Am Ziel nachsehen</button>
				</form>
				{#if !data.cleanWait}
					<form method="POST" action="?/entfernen" class="buttons" use:enhance={stay}>
						<label class="check">
							<input type="checkbox" name="sicher" value="1" />
							Ja, die gefundenen Einträge am Ziel entfernen
						</label>
						<button class="btn btn-danger" type="submit">Entfernen</button>
					</form>
				{:else}
					<span class="muted small">{data.cleanWait}</span>
				{/if}
			</div>
			{#if form?.cleanupConfirm}<p class="err" role="alert">{form.cleanupConfirm}</p>{/if}
			{#if form?.cleanup}
				{@const c = form.cleanup}
				{#if c.error}<p class="note bad" role="alert">{c.error}</p>{/if}
				<p role="status">
					{#if c.mode === 'delete'}
						<strong>{c.counts.deleted} entfernt.</strong>
					{:else}
						<strong>{c.counts.found} am Ziel gefunden.</strong>
					{/if}
					{c.counts.missing} liegen nicht am Ziel
					{#if c.counts.conflict > 0}· {c.counts.conflict} überschneiden sich mit einem anderen Ziel{/if}
					{#if c.counts.foreign > 0}· {c.counts.foreign} in fremden Sites{/if}
					{#if c.counts.error > 0}· {c.counts.error} mit Fehler{/if}
					{#if c.counts.later > 0}
						· {c.counts.later} folgen im nächsten Durchgang: einfach noch einmal auslösen
					{/if}
				</p>
				{#if c.items.length > 0}
					<div class="scroll">
						<table>
							<thead><tr><th>Am Ziel</th><th>Stand</th><th>Hinweis</th></tr></thead>
							<tbody>
								{#each c.items as i (i.site + '/' + i.targetPath + '/' + i.reason)}
									<tr>
										<td class="mono small">{i.site} · {i.targetPath}</td>
										<td>
											<Chip kind={cleanupChip[i.state]} label={cleanupLabel[i.state]} />
										</td>
										<td class="small">{i.detail || i.reason}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
					{#if c.more > 0}<p class="muted small">und {c.more} weitere.</p>{/if}
				{/if}
			{/if}
		</div>
	{/if}
	<p class="muted small">
		Systemdateien, temporäre Dateien und Verknüpfungen, die fileshift automatisch ausschließt, lässt
		Migration Manager nur über seine eigenen Einstellungen aus (versteckte Dateien, Dateiendungen).
		Berechtigungen der Freigabe werden nicht übernommen: Schalte in den Einstellungen von Migration
		Manager die Übernahme der Berechtigungen der Dateifreigabe aus.
	</p>
</section>

<style>
	.cleanup {
		border-top: 1px solid var(--border);
		margin: 14px 0;
		padding-top: 14px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.cleanup h3,
	.cleanup p {
		margin: 0;
	}
	.problems {
		margin: 6px 0 0;
		padding-left: 18px;
		font-size: 13px;
	}
	td.mono {
		word-break: break-all;
	}
	#seit-export h3 {
		margin: 16px 0 6px;
		font-size: 15px;
	}
	.plain {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		overflow-wrap: anywhere;
	}
	.row-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
		margin-top: 14px;
	}
	.again {
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-width: 420px;
	}
	.again p {
		margin: 0;
	}
</style>
