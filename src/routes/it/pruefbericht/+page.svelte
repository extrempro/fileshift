<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ScanProgress from '#lib/components/ScanProgress.svelte';
	import { withParams } from '#lib/query.ts';
	import {
		CATEGORIES,
		formatBytes,
		formatNumber,
		ruleInfo,
		SEVERITY_LABEL
	} from '#lib/findings.ts';

	let { data, form } = $props();

	const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

	/** Adresse des Prüfberichts mit geänderten Parametern. */
	const link = (changes: Record<string, string | null>) =>
		resolve('/it/pruefbericht') + withParams(page.url.search, changes);

	const exportHref = $derived(
		resolve('/it/pruefbericht/export') + withParams(page.url.search, { seite: null, fund: null })
	);

	const sel = $derived(data.scan ? data.selected : null);
	const selInfo = $derived(sel ? ruleInfo(sel.rule) : null);
	const selDetails = $derived(
		(sel?.details ?? {}) as {
			relLength?: number;
			prefixLength?: number;
			total?: number;
			count?: number;
			bytes?: number;
			targets?: string[];
			links?: number;
		}
	);
</script>

<svelte:head><title>Prüfbericht · fileshift</title></svelte:head>

<div class="head">
	<div>
		{#if data.scan}
			<p class="muted small">
				Scan vom {dateTime.format(data.scan.startedAt)} · {formatNumber(data.scan.stats.files ?? 0)} Dateien
				· {formatBytes(data.scan.stats.bytes ?? 0)}
			</p>
		{/if}
		<h1>Prüfbericht</h1>
	</div>
	<div class="actions">
		{#if data.scan}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
			<a class="btn btn-secondary" href={exportHref} data-sveltekit-reload>
				Liste exportieren (CSV)
			</a>
		{/if}
		{#if data.isAdmin}
			<form method="POST" action="?/scan">
				<button class="btn" type="submit" disabled={data.pending}>
					{data.pending ? 'Scan läuft …' : 'Scan starten'}
				</button>
			</form>
		{/if}
	</div>
</div>

<ScanProgress initial={data.status} />

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
{#if form?.error}<p class="note bad" role="alert">{form.error}</p>{/if}
{#if data.lastFailed}
	<p class="note bad" role="alert">Der letzte Scan ist fehlgeschlagen: {data.lastFailed}</p>
{/if}

{#if !data.scan}
	<div class="card">
		<h2>Noch kein Scan</h2>
		<p class="muted">
			Richte zuerst unter <a href={resolve('/it/quellen')}>Quellen</a> mindestens eine Freigabe ein und
			starte dann den ersten Scan.
		</p>
	</div>
{:else}
	<div class="kpis">
		<div class="card">
			<div class="muted small">Blocker</div>
			<div class="num bad-text">{formatNumber(data.numbers.blocker)}</div>
			<div class="muted small">
				{formatNumber(data.numbers.blockerOpen)} offen · verhindern die Freigabe
			</div>
		</div>
		<div class="card">
			<div class="muted small">Warnungen</div>
			<div class="num warn-text">{formatNumber(data.numbers.warning)}</div>
			<div class="muted small">funktionieren danach evtl. nicht</div>
		</div>
		<div class="card">
			<div class="muted small">Automatisch ausgeschlossen</div>
			<div class="num">{formatNumber(data.numbers.excluded)}</div>
			<div class="muted small">Systemdateien, Temp-Dateien, Verknüpfungen</div>
		</div>
		<div class="card">
			<div class="muted small">Pfade über 400 Zeichen (Ziel)</div>
			<div class="num">{formatNumber(data.numbers.pathLength)}</div>
			<div class="muted small">
				dazu {formatNumber(data.numbers.localPath)} lange lokale Sync-Pfade
			</div>
		</div>
	</div>

	{#if data.scan.stats.changes}
		{@const c = data.scan.stats.changes}
		<p class="muted small changes">
			Seit dem vorherigen Scan: {formatNumber(c.added)} neu · {formatNumber(c.changed)} geändert ·
			{formatNumber(c.moved)} umbenannt oder verschoben · {formatNumber(c.deleted)} gelöscht
		</p>
	{/if}

	<div class="cols">
		<section class="card list" aria-label="Funde">
			<nav class="chips" aria-label="Kategorie">
				<!-- eslint-disable svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
				<a
					class="chip"
					class:on={!data.filters.category}
					href={link({ kategorie: null, seite: null, fund: null })}
					aria-current={!data.filters.category ? 'true' : undefined}
				>
					Alle <span>{formatNumber(data.numbers.total)}</span>
				</a>
				{#each CATEGORIES as cat (cat.id)}
					<a
						class="chip"
						class:on={data.filters.category === cat.id}
						href={link({ kategorie: cat.id, seite: null, fund: null })}
						aria-current={data.filters.category === cat.id ? 'true' : undefined}
					>
						{cat.label} <span>{formatNumber(data.numbers.byCategory[cat.id] ?? 0)}</span>
					</a>
				{/each}
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</nav>

			<form method="GET" class="filters">
				{#if data.filters.category}<input
						type="hidden"
						name="kategorie"
						value={data.filters.category}
					/>{/if}
				<label>
					Quelle
					<select name="quelle">
						<option value="">Alle</option>
						{#each data.options.sources as s (s.id)}
							<option value={s.id} selected={data.filters.sourceId === s.id}>{s.name}</option>
						{/each}
					</select>
				</label>
				<label>
					Ordner (oberste Ebene)
					<select name="ordner">
						<option value="">Alle</option>
						{#each data.options.tops as top (top)}
							<option value={top} selected={data.filters.top === top}>{top}</option>
						{/each}
					</select>
				</label>
				<label>
					Stufe
					<select name="stufe">
						<option value="">Alle</option>
						{#each Object.entries(SEVERITY_LABEL) as [value, label] (value)}
							<option {value} selected={data.filters.severity === value}>{label}</option>
						{/each}
					</select>
				</label>
				<label>
					Status
					<select name="status">
						<option value="">Alle</option>
						<option value="open" selected={data.filters.status === 'open'}>offen</option>
						<option value="exception" selected={data.filters.status === 'exception'}>
							Ausnahme
						</option>
					</select>
				</label>
				<label class="grow">
					Pfad suchen
					<input
						type="search"
						name="suche"
						value={data.filters.q ?? ''}
						placeholder="z. B. Jahresabschluss"
					/>
				</label>
				<button class="btn btn-secondary" type="submit">Filtern</button>
			</form>

			<p class="muted small" role="status">
				{formatNumber(data.list.total)} Funde{data.list.pages > 1
					? ` · Seite ${data.page} von ${data.list.pages}`
					: ''}
			</p>

			<div class="scroll">
				<table>
					<thead>
						<tr><th>Stufe</th><th>Kategorie</th><th>Pfad</th><th>Quelle</th><th>Status</th></tr>
					</thead>
					<tbody>
						{#each data.list.rows as row (row.id)}
							{@const count = (row.details as { count?: number }).count}
							<tr class:selected={sel?.id === row.id}>
								<td><span class="pill {row.severity}">{SEVERITY_LABEL[row.severity]}</span></td>
								<td class="nowrap">{ruleInfo(row.rule).label}</td>
								<td>
									<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
									<a class="path" href={link({ fund: row.id })} data-sveltekit-noscroll>
										{row.path || '(oberste Ebene)'}
									</a>{#if count}<span class="muted small">
											· {formatNumber(count)} Dateien
										</span>{/if}
								</td>
								<td>{row.sourceName}</td>
								<td class="nowrap muted">{row.status === 'exception' ? 'Ausnahme' : 'offen'}</td>
							</tr>
						{:else}
							<tr><td colspan="5" class="muted">Keine Funde für diese Auswahl.</td></tr>
						{/each}
					</tbody>
				</table>
			</div>

			{#if data.list.pages > 1}
				<nav class="pager" aria-label="Seiten">
					<!-- eslint-disable svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
					{#if data.page > 1}
						<a class="btn btn-secondary" href={link({ seite: String(data.page - 1), fund: null })}>
							Zurück
						</a>
					{/if}
					{#if data.page < data.list.pages}
						<a class="btn btn-secondary" href={link({ seite: String(data.page + 1), fund: null })}>
							Weiter
						</a>
					{/if}
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</nav>
			{/if}
		</section>

		{#if sel && selInfo}
			<aside class="card detail" aria-label="Details zum Fund">
				<div class="row">
					<span class="pill {sel.severity}">{SEVERITY_LABEL[sel.severity]}</span>
					<span class="muted small">{selInfo.label} · {sel.sourceName}</span>
				</div>
				<div class="mono box">{sel.uncPath}\{sel.path.replaceAll('/', '\\')}</div>
				<div>
					<h2 class="label">Problem</h2>
					<p>{selInfo.problem}</p>
					{#if selDetails.count}<p class="muted small">
							{formatNumber(selDetails.count)} Dateien in diesem Ordner.
						</p>{/if}
					{#if selDetails.bytes}<p class="muted small">
							Größe: {formatBytes(selDetails.bytes)}
						</p>{/if}
					{#if selDetails.targets}
						<p class="muted small">Verweist auf:</p>
						<ul class="targets">
							{#each selDetails.targets as target (target)}<li class="mono">{target}</li>{/each}
						</ul>
						{#if selDetails.links && selDetails.links > selDetails.targets.length}
							<p class="muted small">
								und {selDetails.links - selDetails.targets.length} weitere Ziele
							</p>
						{/if}
					{/if}
				</div>
				{#if selDetails.total}
					<div>
						<h2 class="label">Pfadlänge</h2>
						<dl>
							<div>
								<dt>Präfix (angenommen)</dt>
								<dd>{selDetails.prefixLength}</dd>
							</div>
							<div>
								<dt>+ Pfad ab der Quelle</dt>
								<dd>{selDetails.relLength}</dd>
							</div>
							<div class="sum">
								<dt>Gesamt (max. {sel.rule === 'path_length' ? 400 : 255})</dt>
								<dd>{selDetails.total}</dd>
							</div>
						</dl>
						<p class="muted small">
							Vorläufig: Solange es kein Mapping gibt, rechnet fileshift mit einer angenommenen
							Länge des Zielpfads.
						</p>
					</div>
				{/if}
				<div class="fix">
					<h2 class="label">Vorschlag</h2>
					<p>{selInfo.fix}</p>
				</div>
				{#if sel.status === 'exception'}
					<p class="note warn">Ausnahme: {sel.exceptionReason}</p>
				{/if}
				{#if data.isAdmin && sel.severity !== 'excluded'}
					<form method="POST" action="?/ausnahme" class="exception">
						<input type="hidden" name="id" value={sel.id} />
						{#if sel.status === 'exception'}
							<input type="hidden" name="aufheben" value="1" />
							<button class="btn btn-secondary" type="submit">Ausnahme aufheben</button>
						{:else}
							<label>
								Begründung für eine Ausnahme
								<input type="text" name="grund" maxlength="500" required />
							</label>
							<button class="btn btn-secondary" type="submit">Als Ausnahme markieren</button>
						{/if}
					</form>
				{/if}
				<p class="muted small">
					Auf der Quelle wird nichts geändert – die NAS ist nur lesend eingebunden.
				</p>
			</aside>
		{/if}
	</div>
{/if}

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 16px;
		align-items: flex-end;
		justify-content: space-between;
		margin-bottom: 20px;
	}
	.head p {
		margin: 0 0 4px;
	}
	.actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.small {
		font-size: 13px;
	}
	.kpis {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 16px;
		margin-bottom: 12px;
	}
	.num {
		font-size: 30px;
		font-weight: 700;
		margin: 6px 0 4px;
	}
	.bad-text {
		color: var(--danger);
	}
	.warn-text {
		color: var(--warn);
	}
	.changes {
		margin: 0 0 16px;
	}
	.cols {
		display: flex;
		flex-wrap: wrap;
		gap: 24px;
		align-items: flex-start;
	}
	.list {
		flex: 999 1 620px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.detail {
		flex: 1 1 340px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.detail p {
		margin: 6px 0 0;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.chip {
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		padding: 8px 14px;
		font-size: 13px;
		font-weight: 500;
		color: var(--text);
		text-decoration: none;
		min-height: 36px;
	}
	.chip span {
		color: var(--text-muted);
	}
	.chip.on {
		background: var(--text);
		color: var(--surface);
		border-color: var(--text);
	}
	.chip.on span {
		color: var(--surface);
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
	.grow {
		flex: 1 1 200px;
	}
	select,
	input[type='search'],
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
	.scroll {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
		min-width: 680px;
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
	tr.selected td {
		background: var(--accent-soft);
	}
	.nowrap {
		white-space: nowrap;
	}
	.path,
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 12.5px;
		word-break: break-all;
	}
	.path {
		color: var(--text);
	}
	.targets {
		margin: 4px 0 0;
		padding-left: 18px;
	}
	.box {
		background: var(--bg);
		border-radius: 8px;
		padding: 10px;
	}
	.pill {
		display: inline-block;
		padding: 2px 8px;
		border-radius: 999px;
		font-size: 12px;
		font-weight: 600;
		white-space: nowrap;
	}
	.pill.blocker {
		background: var(--danger-soft);
		color: var(--danger);
	}
	.pill.warning {
		background: var(--warn-soft);
		color: var(--warn);
	}
	.pill.excluded {
		background: var(--border);
		color: var(--text-muted);
	}
	.row {
		display: flex;
		gap: 8px;
		align-items: center;
		flex-wrap: wrap;
	}
	.label {
		font-size: 12px;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--text-muted);
	}
	dl {
		margin: 8px 0 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 13px;
	}
	dl div {
		display: flex;
		justify-content: space-between;
	}
	dd {
		margin: 0;
		font-weight: 600;
	}
	dl .sum {
		border-top: 1px solid var(--border);
		padding-top: 6px;
	}
	.fix {
		background: var(--accent-soft);
		border-radius: 8px;
		padding: 12px;
	}
	.exception {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.pager {
		display: flex;
		gap: 8px;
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
		background: var(--danger-soft);
		color: var(--danger);
	}
	.note.warn {
		background: var(--warn-soft);
		color: var(--warn);
		margin: 0;
	}
</style>
