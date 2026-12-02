<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { formatNumber } from '#lib/findings.ts';
	import { withParams } from '#lib/query.ts';

	let { data } = $props();

	const link = (changes: Record<string, string | null>) =>
		resolve('/it/berechtigungen') + withParams(page.url.search, changes);

	const RIGHT: Record<string, string> = {
		full: 'Vollzugriff',
		change: 'Ändern',
		read: 'Lesen',
		other: 'Sonstiges'
	};
	const KIND: Record<string, string> = {
		user: 'Person',
		group: 'Gruppe',
		wellknown: 'System',
		local: 'Lokal (NAS)',
		unknown: 'Nicht zugeordnet'
	};
	const stats = $derived(data.scan?.stats ?? {});
	const problem = $derived(
		stats.permissionsError ??
			stats.acl?.skipped ??
			stats.acl?.message ??
			stats.principals?.skipped ??
			stats.principals?.message ??
			null
	);
</script>

<svelte:head><title>Berechtigungen · fileshift</title></svelte:head>

<div class="head">
	<p class="muted small">
		Rechte der obersten Ebene und aller Ordner mit eigenen Rechten. Grundlage für die späteren
		Vorschläge zu Teams und Mitgliedern.
	</p>
	<h1>Berechtigungen</h1>
</div>

{#if !data.scan}
	<div class="card"><h2>Noch kein Scan</h2></div>
{:else}
	{#if problem}
		<p class="note warn" role="status">Die Berechtigungen sind unvollständig: {problem}</p>
	{/if}
	{#if stats.acl?.folders !== undefined}
		<p class="muted small">
			{formatNumber(stats.acl.folders ?? 0)} Ordner geprüft · {formatNumber(stats.acl.stored ?? 0)} mit
			gespeicherten Rechten{stats.acl.errors
				? ` · ${formatNumber(stats.acl.errors)} nicht lesbar`
				: ''}
			{#if stats.principals?.total !== undefined}
				· {formatNumber(stats.principals.total ?? 0)} Kennungen, davon {formatNumber(
					stats.principals.unknown ?? 0
				)} nicht zugeordnet{/if}
			{#if stats.principals?.source === 'ldap'}· Gruppen aus dem lokalen AD{/if}
		</p>
	{/if}

	<section class="card">
		<form method="GET" class="filters">
			<label>
				Quelle
				<select name="quelle">
					<option value="">Alle</option>
					{#each data.sources as s (s.id)}
						<option value={s.id} selected={data.filters.sourceId === s.id}>{s.name}</option>
					{/each}
				</select>
			</label>
			<label>
				Ordner (oberste Ebene)
				<input type="text" name="ordner" value={data.filters.top ?? ''} />
			</label>
			<label class="check">
				<input type="checkbox" name="eigene" value="1" checked={data.filters.onlyExplicit} />
				nur Unterordner mit eigenen Rechten
			</label>
			<button class="btn btn-secondary" type="submit">Filtern</button>
		</form>

		<p class="muted small" role="status">
			{formatNumber(data.list.total)} Ordner{data.list.pages > 1
				? ` · Seite ${data.page} von ${data.list.pages}`
				: ''}
		</p>

		{#each data.list.rows as folder (folder.id)}
			<details>
				<summary>
					<span class="mono">{folder.sourceName} / {folder.path || '(oberste Ebene)'}</span>
					<span class="muted small">
						{folder.entries.length} Einträge{folder.protected
							? ' · Vererbung unterbrochen'
							: folder.explicit && folder.depth > 1
								? ' · eigene Rechte'
								: ''}
					</span>
				</summary>
				<div class="scroll">
					<table>
						<thead>
							<tr><th>Name</th><th>Art</th><th>Recht</th><th>Herkunft</th><th>Personen</th></tr>
						</thead>
						<tbody>
							{#each folder.entries as e, i (i)}
								<tr>
									<td class:mono={e.kind === 'unknown' || e.kind === 'local'}>{e.name}</td>
									<td>{KIND[e.kind]}</td>
									<td>{e.type === 'deny' ? 'Verweigert: ' : ''}{RIGHT[e.right]}</td>
									<td>{e.inherited ? 'geerbt' : 'direkt gesetzt'}</td>
									<td>
										{e.persons ?? '–'}{#if e.withoutEntra > 0}<span class="muted small">
												· {e.withoutEntra} ohne Entra-Konto
											</span>{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</details>
		{:else}
			<p class="muted">Keine Ordner mit gespeicherten Rechten für diese Auswahl.</p>
		{/each}

		{#if data.list.pages > 1}
			<nav class="pager" aria-label="Seiten">
				<!-- eslint-disable svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
				{#if data.page > 1}<a
						class="btn btn-secondary"
						href={link({ seite: String(data.page - 1) })}
					>
						Zurück
					</a>{/if}
				{#if data.page < data.list.pages}<a
						class="btn btn-secondary"
						href={link({ seite: String(data.page + 1) })}
					>
						Weiter
					</a>{/if}
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</nav>
		{/if}
	</section>

	{#if data.unresolved.unknown.length > 0 || data.unresolved.pending > 0}
		<section class="card">
			<h2>Nicht zugeordnete Kennungen</h2>
			<p class="muted small">
				Gelöschte Konten, Gruppen, die nicht nach Entra synchronisiert werden, und lokale Konten der
				NAS. Sie werden bei Vorschlägen nicht berücksichtigt.
				{#if data.unresolved.pending > 0}
					{formatNumber(data.unresolved.pending)} Kennungen wurden noch nicht abgefragt.{/if}
			</p>
			<ul class="sids">
				{#each data.unresolved.unknown as u (u.sid)}
					<li>
						<span class="mono">{u.sid}</span> <span class="muted small">· {KIND[u.kind]}</span>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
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
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: flex-end;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-muted);
	}
	label.check {
		flex-direction: row;
		align-items: center;
		gap: 8px;
		min-height: 40px;
		font-size: 14px;
		color: var(--text);
	}
	label.check input {
		width: 18px;
		height: 18px;
	}
	select,
	input[type='text'] {
		min-height: 40px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 0 10px;
		font: inherit;
		font-size: 14px;
		background: var(--surface);
		color: var(--text);
	}
	details {
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 0 14px;
	}
	summary {
		cursor: pointer;
		padding: 12px 0;
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		justify-content: space-between;
		align-items: center;
		min-height: 44px;
	}
	.scroll {
		overflow-x: auto;
		padding-bottom: 10px;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
		min-width: 560px;
	}
	th {
		text-align: left;
		padding: 6px 10px;
		font-size: 12px;
		color: var(--text-muted);
	}
	td {
		border-top: 1px solid var(--border);
		padding: 8px 10px;
	}
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 12.5px;
		word-break: break-all;
	}
	.sids {
		margin: 0;
		padding-left: 18px;
	}
	.pager {
		display: flex;
		gap: 8px;
	}
	.note.warn {
		background: var(--warn-soft);
		color: var(--warn);
		border-radius: 8px;
		padding: 10px 14px;
		margin: 0 0 16px;
	}
</style>
