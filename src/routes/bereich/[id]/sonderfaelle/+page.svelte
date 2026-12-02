<script lang="ts">
	import { resolve } from '$app/paths';
	import { SPECIAL_DECISIONS, formatBytes, formatNumber } from '#lib/findings.ts';
	let { data, form } = $props();
	const v = $derived(data.special);
	const exportLink = (rule: string) =>
		resolve('/bereich/[id]/dateien/export', { id: data.area.id }) +
		`?art=${encodeURIComponent(rule)}`;
	const rightLabel = { read: 'Lesen', change: 'Ändern', none: 'Kein Zugriff' };
	const canSuggest = $derived(
		v.groups.filter((g) => g.decision === '' && g.text.suggested !== 'other_target').length
	);
</script>

<svelte:head><title>{data.area.name} · Alte Daten und Sonderfälle · fileshift</title></svelte:head>

<h2>4. Alte Daten und Sonderfälle</h2>
<p class="lead">
	Manche Dateien passen nicht gut nach Teams, und manches wird vielleicht gar nicht mehr gebraucht.
	Entscheide je Gruppe, was damit geschehen soll. Bis zum Umzug kannst du jede Entscheidung ändern.
</p>

{#if form?.top && form?.message}<p class="note ok" role="status">{form.message}</p>{/if}

{#if v.groups.length === 0}
	<section class="card">
		<p>
			<strong class="good">Hier ist nichts zu entscheiden.</strong> In deinem Bereich gibt es keine Sonderfälle.
		</p>
	</section>
{:else}
	<div class="progress">
		<p>
			<strong>{v.progress.groups - v.progress.pendingGroups} von {v.progress.groups}</strong>
			Gruppen entschieden{v.progress.done ? '. Dieser Schritt ist fertig.' : '.'}
		</p>
		<progress max={v.progress.groups} value={v.progress.groups - v.progress.pendingGroups}>
			{v.progress.groups - v.progress.pendingGroups} von {v.progress.groups}
		</progress>
		{#if canSuggest > 0}
			<form method="POST" action="?/vorschlaege">
				<button class="btn btn-secondary" type="submit" disabled={data.locked}>
					Für {canSuggest} offene {canSuggest === 1 ? 'Gruppe' : 'Gruppen'} den Vorschlag übernehmen
				</button>
			</form>
		{/if}
	</div>
{/if}

<fieldset class="lockable" disabled={data.locked}>
	{#each v.groups as g, i (g.key)}
		<section class="card group" id="gruppe-{i + 1}">
			<div class="top">
				<h3>{g.text.title}{g.folder ? `: ${g.folder}` : ''}</h3>
				<span class="tag" class:open={g.decision === ''}>
					{g.decision === '' ? 'offen' : SPECIAL_DECISIONS[g.decision].label}
				</span>
			</div>
			<p class="muted small">
				{formatNumber(g.count)}
				{g.count === 1 ? 'Datei' : 'Dateien'}{g.bytes ? ` · ${formatBytes(g.bytes)}` : ''}
			</p>
			<p>{g.text.why}</p>
			{#if g.examples.length > 0}
				<p class="small">
					Zum Beispiel: <span class="mono">{g.examples.join(' · ')}</span>
					{#if g.rule}
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- exportLink() baut mit resolve() -->
						· <a href={exportLink(g.rule)} download>Liste herunterladen</a>
					{/if}
				</p>
			{/if}

			{#if form?.key === g.key && form?.message}
				<p class="note ok" role="status">{form.message}</p>
			{/if}

			<form method="POST" action="?/entscheiden#gruppe-{i + 1}">
				<input type="hidden" name="key" value={g.key} />
				<fieldset>
					<legend>Was soll damit geschehen?</legend>
					{#each g.text.options as o (o)}
						<label class="radio">
							<input type="radio" name="decision" value={o} checked={g.decision === o} required />
							<span>
								<strong>{SPECIAL_DECISIONS[o].label}</strong>
								{#if g.text.suggested === o}<span class="hint">Vorschlag</span>{/if}
								<span class="muted small block">{SPECIAL_DECISIONS[o].meaning}</span>
							</span>
						</label>
					{/each}
				</fieldset>
				<label class="note-field">
					Hinweis für die IT (nötig bei „Kommt woanders hin“)
					<textarea
						name="note"
						rows="2"
						maxlength="1000"
						aria-invalid={form?.key === g.key && form?.error ? 'true' : undefined}
						aria-describedby={form?.key === g.key && form?.error ? `e-${i}` : undefined}
						>{form?.key === g.key && form?.error ? form.note : g.note}</textarea
					>
				</label>
				{#if form?.key === g.key && form?.error}
					<p class="err" id="e-{i}" role="alert">{form.error}</p>
				{/if}
				<div>
					<button class="btn" type="submit">
						Speichern<span class="visually-hidden">: {g.text.title}</span>
					</button>
				</div>
			</form>
		</section>
	{/each}

	{#if v.keeps}
		<section class="card" id="rechte">
			<h3>Wer darf an die Dateien, die auf dem Laufwerk bleiben?</h3>
			<p>
				Diese Dateien kommen in einen eigenen Ordner eures Bereichs. Lege fest, wer dort lesen oder
				ändern darf. Verantwortliche und Vertretung haben immer Zugriff.
			</p>
			{#if form?.rights && form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
			<form method="POST" action="?/rechte#rechte">
				<div class="scroll">
					<table>
						<thead><tr><th>Person</th><th>Zugriff</th></tr></thead>
						<tbody>
							{#each v.people as p (p.accountId)}
								<tr>
									<td>
										<strong>{p.displayName}</strong>
										{#if p.department}<div class="muted small">{p.department}</div>{/if}
									</td>
									<td>
										{#if p.fixed}
											Ändern <span class="muted small">(verantwortlich oder Vertretung)</span>
										{:else if !p.possible}
											<span class="muted small">
												Nicht möglich: Dieses Konto gibt es nur in Microsoft 365, nicht auf dem
												Laufwerk. Frag bei Bedarf die IT.
											</span>
										{:else}
											<label class="visually-hidden" for="r-{p.accountId}">
												Zugriff für {p.displayName}
											</label>
											<select id="r-{p.accountId}" name="r_{p.accountId}" value={p.right}>
												<option value="">noch offen (Vorschlag: {rightLabel[p.suggested]})</option>
												<option value="read">Lesen</option>
												<option value="change">Ändern</option>
												<option value="none">Kein Zugriff</option>
											</select>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<div class="buttons"><button class="btn" type="submit">Zugriff speichern</button></div>
			</form>
			{#if v.progress.pendingRights > 0}
				<p class="muted small">
					Noch offen: {v.progress.pendingRights}
					{v.progress.pendingRights === 1 ? 'Person' : 'Personen'}.
				</p>
			{/if}
		</section>
	{/if}
</fieldset>

<style>
	.lockable {
		border: 0;
		padding: 0;
		margin: 0;
		min-width: 0;
	}
	h2 {
		margin: 0 0 6px;
	}
	h3 {
		margin: 0;
		font-size: 16px;
	}
	.lead {
		max-width: 76ch;
		margin: 0 0 16px;
	}
	.small {
		font-size: 13px;
	}
	.good {
		color: var(--ok);
	}
	.progress {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 20px;
		align-items: center;
		margin-bottom: 16px;
	}
	.progress p {
		margin: 0;
	}
	progress {
		width: 200px;
		height: 10px;
	}
	section {
		margin-bottom: 16px;
		scroll-margin-top: 12px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		justify-content: space-between;
		align-items: center;
	}
	.top + p {
		margin: 4px 0 0;
	}
	section > p {
		max-width: 84ch;
	}
	.tag {
		border: 1px solid var(--ok);
		color: var(--ok);
		border-radius: 999px;
		padding: 3px 10px;
		font-size: 12.5px;
	}
	.tag.open {
		border-color: var(--warn);
		color: var(--warn);
	}
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 12.5px;
		word-break: break-all;
	}
	fieldset {
		border: 0;
		padding: 0;
		margin: 12px 0;
	}
	legend {
		font-size: 12px;
		color: var(--text-muted);
		margin-bottom: 4px;
	}
	.radio {
		display: flex;
		gap: 10px;
		align-items: flex-start;
		padding: 6px 0;
		min-height: 40px;
	}
	.radio input {
		margin-top: 4px;
	}
	.block {
		display: block;
	}
	.hint {
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		padding: 0 8px;
		font-size: 12px;
		margin-left: 6px;
	}
	.note-field {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-muted);
		max-width: 640px;
		margin-bottom: 10px;
	}
	textarea,
	select {
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 8px 10px;
		font: inherit;
		font-size: 14px;
		background: var(--surface);
		color: var(--text);
	}
	select {
		min-height: 40px;
	}
	.err {
		color: var(--danger);
		font-size: 13px;
		margin: 0 0 8px;
	}
	.scroll {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 14px;
		min-width: 480px;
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
		vertical-align: top;
	}
	.buttons {
		margin-top: 12px;
	}
	.note {
		border-radius: 8px;
		padding: 10px 14px;
		margin: 10px 0;
	}
	.note.ok {
		background: var(--ok-soft);
		color: var(--ok);
	}
</style>
