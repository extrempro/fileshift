<script lang="ts">
	import Chip from '#lib/components/Chip.svelte';
	import { resolve } from '$app/paths';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	let { data, form } = $props();

	const manual = (sourceId: string, path: string) =>
		resolve('/it/mapping/neu') +
		`?quelle=${encodeURIComponent(sourceId)}&pfad=${encodeURIComponent(path)}`;
	const kindLabel = {
		team: 'Team',
		archive: 'Archiv-Site ohne Team',
		review: 'Kein fertiger Vorschlag'
	};
	const ready = $derived(data.suggestions.filter((s) => s.kind !== 'review').length);
</script>

<svelte:head><title>Vorschläge · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Vorschläge</h1>
		<p class="lead">
			Entwurf aus dem letzten Scan und den Rechten der Ordner. Nichts davon gilt, bevor du es
			übernimmst; danach kannst du alles im Mapping und unter Zuständigkeiten ändern.
		</p>
	</div>
</header>

{#if form?.applied}
	<p class="note ok" role="status">
		Übernommen: Bereich
		<a href={resolve('/it/zustaendigkeiten/[id]', { id: form.applied.areaId })}>
			{form.applied.areaName}
		</a>
		mit {form.applied.mappings}
		{form.applied.mappings === 1 ? 'Mapping-Zeile' : 'Mapping-Zeilen'}{form.applied.owner
			? ' und verantwortlicher Person'
			: '. Eine verantwortliche Person fehlt noch'}.
	</p>
{/if}
{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
{#if form?.error}<p class="note bad" role="alert">{form.error}</p>{/if}

{#if data.suggestions.length === 0}
	<section class="card">
		<p class="muted">
			Keine offenen Vorschläge: Alle Ordner sind zugeordnet, oder es gibt noch keinen Scan.
		</p>
	</section>
{:else}
	<p class="muted small">
		{data.suggestions.length}
		Ordner ohne Zuordnung, davon {ready} mit fertigem Vorschlag.
	</p>
{/if}

{#each data.suggestions as s (s.sourceId + '/' + s.path)}
	<section class="card">
		<div class="card-head">
			<div>
				<h2>{s.path}</h2>
				<p class="muted small">
					{s.sourceName} · {formatNumber(s.filesTotal)} Dateien · {formatBytes(s.bytesTotal)}
					{#if s.persons !== null}· {s.persons} Personen mit Zugriff{/if}
					{#if s.departments.length > 0}
						· {s.departments.map((d) => `${d.name} (${d.persons})`).join(', ')}
					{/if}
				</p>
			</div>
			<Chip kind={s.kind === 'review' ? 'wait' : 'open'} label={kindLabel[s.kind]} />
		</div>

		{#if s.kind !== 'review'}
			<p>
				{s.kind === 'archive' ? 'Archiv-Site' : 'Team'} <strong>„{s.teamName}“</strong>{s.shared
					? ', als gemeinsamer Bereich mit mehreren Verantwortlichen'
					: ''}.
				{#if s.kind === 'team'}Der Inhalt kommt in den Kanal „Allgemein“.{/if}
			</p>
		{/if}

		{#if s.hints.length > 0}
			<ul class="hints">
				{#each s.hints as h (h)}<li>{h}</li>{/each}
			</ul>
		{/if}

		{#if data.isAdmin}
			{#if s.kind === 'review'}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- manual() baut mit resolve() -->
				<a class="btn btn-secondary" href={manual(s.sourceId, s.path)}>Selbst zuordnen</a>
			{:else}
				<form method="POST" action="?/uebernehmen" class="stack apply">
					<input type="hidden" name="sourceId" value={s.sourceId} />
					<input type="hidden" name="path" value={s.path} />
					{#if s.channels.length > 0}
						<fieldset>
							<legend>Private Kanäle für Unterordner mit engeren Rechten</legend>
							{#each s.channels as c (c.path)}
								<label class="check">
									<input type="checkbox" name="channel" value={c.path} checked />
									<span>
										{c.path.slice(s.path.length + 1)}
										<span class="muted small">
											→ Kanal „{c.name}“ · {c.persons}
											{c.persons === 1 ? 'Person' : 'Personen'} · {formatNumber(c.filesTotal)} Dateien
										</span>
									</span>
								</label>
							{/each}
						</fieldset>
					{/if}
					<label class="owner">
						Verantwortlich
						<select name="ownerId">
							<option value="">(später festlegen)</option>
							{#each s.owners as o (o.accountId)}
								<option value={o.accountId}>
									{o.displayName}{o.department ? ` · ${o.department}` : ''} – {o.reason}
								</option>
							{/each}
						</select>
					</label>
					<div class="buttons">
						<button class="btn" type="submit">
							Übernehmen<span class="visually-hidden">: {s.path}</span>
						</button>
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- manual() baut mit resolve() -->
						<a class="btn btn-secondary" href={manual(s.sourceId, s.path)}>Selbst zuordnen</a>
					</div>
				</form>
			{/if}
			{#if s.splittable}
				<form method="POST" action="?/aufteilen" class="split">
					<input type="hidden" name="sourceId" value={s.sourceId} />
					<input type="hidden" name="path" value={s.path} />
					<button class="link" type="submit">
						Aufteilen<span class="visually-hidden">: {s.path}</span>
					</button>
					<span class="muted small">
						Nur ein Sammelordner? Dann gibt es stattdessen Vorschläge für seine Unterordner.
					</span>
				</form>
			{/if}
		{:else if s.channels.length > 0 || s.owners.length > 0}
			<p class="muted small">
				{#if s.channels.length > 0}
					Private Kanäle: {s.channels.map((c) => c.name).join(', ')}.
				{/if}
				{#if s.owners.length > 0}
					Mögliche Verantwortliche: {s.owners.map((o) => o.displayName).join(', ')}.
				{/if}
			</p>
		{/if}
	</section>
{/each}

{#if data.splits.length > 0}
	<section class="card">
		<h2>Sammelordner</h2>
		<p class="muted small">
			Diese Ordner werden nicht selbst zugeordnet. Jeder Unterordner braucht eine eigene Zuordnung.
		</p>
		<ul class="splits">
			{#each data.splits as c (c.sourceId + '/' + c.path)}
				<li>
					<div>
						<strong>{c.path}</strong>
						<span class="muted small">· {c.sourceName}</span>
						{#if c.missing}
							<div class="flag">Fehlt im letzten Scan (umbenannt, verschoben oder gelöscht)</div>
						{:else if c.filesDirect > 0}
							<div class="flag">
								{formatNumber(c.filesDirect)}
								{c.filesDirect === 1 ? 'Datei liegt' : 'Dateien liegen'} direkt in diesem Ordner und
								{c.filesDirect === 1 ? 'hat' : 'haben'} kein Ziel.
							</div>
						{/if}
					</div>
					{#if data.isAdmin}
						<form method="POST" action="?/aufheben">
							<input type="hidden" name="sourceId" value={c.sourceId} />
							<input type="hidden" name="path" value={c.path} />
							<button class="btn btn-secondary" type="submit">
								Aufteilung aufheben<span class="visually-hidden">: {c.path}</span>
							</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.splits {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.splits li {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		justify-content: space-between;
		align-items: center;
		border-top: 1px solid var(--border);
		padding: 10px 0;
	}
</style>
