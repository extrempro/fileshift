<script lang="ts">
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

<div class="head">
	<p class="muted small">
		Entwurf aus dem letzten Scan und den Rechten der Ordner. Nichts davon gilt, bevor du es
		übernimmst; danach kannst du alles im Mapping und unter Zuständigkeiten ändern.
	</p>
	<h1>Vorschläge</h1>
</div>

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
		<div class="top">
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
			<span class="tag" class:review={s.kind === 'review'}>{kindLabel[s.kind]}</span>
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
				<form method="POST" action="?/uebernehmen" class="apply">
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
	.split {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 10px;
		align-items: center;
		margin-top: 12px;
	}
	.link {
		background: none;
		border: 0;
		padding: 0;
		min-height: 32px;
		font: inherit;
		font-size: 14px;
		color: var(--accent, inherit);
		text-decoration: underline;
		cursor: pointer;
	}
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
	.flag {
		color: var(--danger);
		font-size: 13px;
	}
	.head {
		margin-bottom: 20px;
	}
	.head p {
		margin: 0 0 4px;
	}
	.small {
		font-size: 13px;
	}
	section {
		margin-bottom: 16px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		justify-content: space-between;
		align-items: start;
	}
	h2 {
		margin: 0;
		word-break: break-word;
	}
	.top p {
		margin: 2px 0 0;
	}
	.tag {
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		padding: 3px 10px;
		font-size: 12.5px;
		white-space: nowrap;
	}
	.tag.review {
		border-color: var(--danger);
		color: var(--danger);
	}
	.hints {
		margin: 8px 0 12px;
		padding-left: 18px;
		font-size: 13.5px;
		color: var(--text-muted);
	}
	.hints li {
		margin: 3px 0;
	}
	.apply {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-top: 8px;
	}
	fieldset {
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 8px 12px;
		margin: 0;
	}
	legend {
		font-size: 12px;
		color: var(--text-muted);
		padding: 0 4px;
	}
	.check {
		display: flex;
		gap: 8px;
		align-items: center;
		min-height: 32px;
		font-size: 14px;
	}
	.owner {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-muted);
		max-width: 560px;
	}
	select {
		min-height: 40px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 0 10px;
		font: inherit;
		font-size: 14px;
		background: var(--surface);
		color: var(--text);
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
	.note {
		border-radius: 8px;
		padding: 10px 14px;
		margin: 0 0 16px;
	}
	.note.ok {
		background: var(--ok-soft);
		color: var(--ok);
	}
	.note.bad {
		border: 1px solid var(--danger);
		color: var(--danger);
	}
</style>
