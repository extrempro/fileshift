<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	import { MAPPING_STATUS_LABEL, MAX_TARGET_PATH, describeTarget } from '#lib/mapping.ts';
	let { data } = $props();

	const newLink = (sourceId: string, path: string) =>
		resolve('/it/mapping/neu') +
		`?quelle=${encodeURIComponent(sourceId)}&pfad=${encodeURIComponent(path)}`;
	const tooLong = $derived(
		data.mappings.filter((m) => m.longest !== null && m.longest > MAX_TARGET_PATH).length
	);
</script>

<svelte:head><title>Mapping · fileshift</title></svelte:head>

<div class="head">
	<p class="muted small">
		Welcher Ordner der NAS kommt in welches Team? Jede Zeile ordnet einen Ordner einem Ziel und
		einem Bereich zu.
	</p>
	<h1>Mapping</h1>
</div>

{#if tooLong > 0}
	<p class="note warn" role="status">
		Bei {tooLong}
		{tooLong === 1 ? 'Zeile ist' : 'Zeilen ist'} der längste Zielpfad länger als {MAX_TARGET_PATH} Zeichen.
	</p>
{/if}

<section class="card">
	<h2>Zugeordnete Ordner</h2>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th>Ordner</th><th>Ziel</th><th>Bereich</th><th class="num">Dateien</th>
					<th class="num">Größe</th><th>Längster Zielpfad</th><th>Status</th>
				</tr>
			</thead>
			<tbody>
				{#each data.mappings as m (m.id)}
					<tr>
						<td>
							<a href={resolve('/it/mapping/[id]', { id: m.id })}>
								<strong>{m.sourcePath}</strong>
							</a>
							<div class="muted small">{m.sourceName}</div>
							{#if m.missing}
								<div class="flag">Fehlt im letzten Scan (umbenannt, verschoben oder gelöscht)</div>
							{/if}
						</td>
						<td>{describeTarget(m.target)}</td>
						<td>
							{#if m.areaId}
								<a href={resolve('/it/zustaendigkeiten/[id]', { id: m.areaId })}>{m.areaName}</a>
							{:else}
								<span class="flag">kein Bereich</span>
							{/if}
						</td>
						<td class="num">{m.filesTotal === null ? '–' : formatNumber(m.filesTotal)}</td>
						<td class="num">{m.bytesTotal === null ? '–' : formatBytes(m.bytesTotal)}</td>
						<td>
							{#if m.target.targetKind === 'nas'}
								<span class="muted">entfällt</span>
							{:else if m.longest === null}
								<span class="muted">nach dem nächsten Scan</span>
							{:else}
								<span class:flag={m.longest > MAX_TARGET_PATH}>
									{m.longest} von {MAX_TARGET_PATH}{m.longest > MAX_TARGET_PATH ? ' – zu lang' : ''}
								</span>
								<meter min="0" max={MAX_TARGET_PATH} value={Math.min(m.longest, MAX_TARGET_PATH)}>
								</meter>
							{/if}
						</td>
						<td>{MAPPING_STATUS_LABEL[m.status] ?? m.status}</td>
					</tr>
				{:else}
					<tr><td colspan="7" class="muted">Noch kein Ordner zugeordnet.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section class="card">
	<h2>Noch nicht zugeordnet</h2>
	<p class="muted small">
		Ordner der obersten Ebene und Unterordner von Sammelordnern aus dem letzten Scan, für die es
		keine Zeile gibt. Unter
		<a href={resolve('/it/vorschlaege')}>Vorschläge</a> steht für jeden ein Entwurf aus den Rechten.
	</p>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th>Ordner</th><th class="num">Dateien</th><th class="num">Größe</th>
					<th><span class="visually-hidden">Aktion</span></th>
				</tr>
			</thead>
			<tbody>
				{#each data.unmapped as f (f.sourceId + '/' + f.path)}
					<tr>
						<td>
							<strong>{f.path}</strong>
							<div class="muted small">{f.sourceName}</div>
						</td>
						<td class="num">{formatNumber(f.filesTotal)}</td>
						<td class="num">{formatBytes(f.bytesTotal)}</td>
						<td class="right">
							{#if data.isAdmin}
								<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- newLink() baut mit resolve() -->
								<a class="btn btn-secondary" href={newLink(f.sourceId, f.path)}>Zuordnen</a>
							{/if}
						</td>
					</tr>
				{:else}
					<tr>
						<td colspan="4" class="muted">
							Alle Ordner sind zugeordnet, oder es gibt noch keinen Scan.
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

{#if data.isAdmin && data.sources.length > 0}
	<section class="card">
		<h2>Unterordner zuordnen</h2>
		<p class="muted small">
			Für Ordner unterhalb der obersten Ebene, die ein eigenes Ziel bekommen sollen, etwa einen
			privaten Kanal. Die tiefere Zeile gilt vor der höheren.
		</p>
		<form method="GET" action={resolve('/it/mapping/neu')} class="inline">
			<label>
				Quelle
				<select name="quelle">
					{#each data.sources as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
				</select>
			</label>
			<label class="grow">
				Pfad des Ordners in der Quelle
				<input type="text" name="pfad" required placeholder="Finanzen/Controlling" />
			</label>
			<button class="btn btn-secondary" type="submit">Weiter</button>
		</form>
	</section>
{/if}

<style>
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
		margin-bottom: 20px;
	}
	.scroll {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 14px;
		min-width: 760px;
	}
	th {
		text-align: left;
		padding: 8px 12px;
		font-size: 12px;
		color: var(--text-muted);
	}
	td {
		border-top: 1px solid var(--border);
		padding: 10px 12px;
		vertical-align: top;
	}
	.num,
	.right {
		text-align: right;
		white-space: nowrap;
	}
	.flag {
		color: var(--danger);
		font-size: 13px;
	}
	meter {
		display: block;
		width: 140px;
		height: 8px;
		margin-top: 4px;
	}
	.note {
		border-radius: 8px;
		padding: 10px 14px;
		margin: 0 0 16px;
	}
	.note.warn {
		border: 1px solid var(--danger);
		color: var(--danger);
	}
	.inline {
		display: flex;
		flex-wrap: wrap;
		gap: 14px;
		align-items: end;
		margin-top: 12px;
	}
	.grow {
		flex: 1 1 280px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-muted);
	}
	input[type='text'],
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
</style>
