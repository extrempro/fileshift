<script lang="ts">
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	import { describeTargetPlain } from '#lib/mapping.ts';
	let { data, form } = $props();
	const open = $derived(data.rows.filter((r) => !r.agreed && !r.openWish && !r.locked).length);
	const date = (d: Date) => new Date(d).toLocaleDateString('de-DE');
</script>

<svelte:head><title>{data.area.name} · Struktur prüfen · fileshift</title></svelte:head>

<h2>1. Struktur prüfen</h2>
<p class="lead">
	Hier siehst du, wohin eure Ordner umziehen sollen. Sag uns je Ordner, ob der neue Ort passt. Wenn
	nicht, schreib kurz, was anders sein soll; die IT meldet sich.
</p>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
{#if form?.error}<p class="note bad" role="alert">{form.error}</p>{/if}

<fieldset class="lockable" disabled={data.locked}>
	{#if data.rows.length === 0}
		<section class="card">
			<p>
				Für diesen Bereich hat die IT noch keine Ordner eingetragen. Schau später wieder vorbei.
			</p>
		</section>
	{:else}
		<div class="progress">
			<p>
				<strong>{data.progress.agreed} von {data.progress.total}</strong>
				{data.progress.total === 1 ? 'Ordner' : 'Ordnern'} bestätigt{data.progress.done
					? '. Dieser Schritt ist fertig.'
					: '.'}
			</p>
			<progress max={data.progress.total} value={data.progress.agreed}>
				{data.progress.agreed} von {data.progress.total}
			</progress>
			{#if open > 1}
				<form method="POST" action="?/allesPasst">
					<button class="btn btn-secondary" type="submit">
						Alle {open} offenen Ordner passen
					</button>
				</form>
			{/if}
		</div>

		{#each data.rows as r (r.id)}
			{@const t = describeTargetPlain(r.target)}
			<section class="card row" class:done={r.agreed}>
				<div class="pair">
					<div>
						<p class="label">Bisher</p>
						<p class="path">{r.sourcePath}</p>
						<p class="muted small">
							Laufwerk „{r.sourceName}“
							{#if r.filesTotal !== null && r.bytesTotal !== null}
								· {formatNumber(r.filesTotal)} Dateien · {formatBytes(r.bytesTotal)}
							{/if}
						</p>
					</div>
					<div class="arrow" aria-hidden="true">→</div>
					<div>
						<p class="label">Neu</p>
						<p class="path">{t.place}</p>
						<p class="muted small">{t.note}</p>
					</div>
				</div>

				{#if r.missing}
					<p class="flag">
						Diesen Ordner gibt es auf dem Laufwerk nicht mehr unter diesem Namen. Die IT prüft das.
					</p>
				{/if}

				{#each r.wishes as w (w.id)}
					<div class="wish">
						<p class="label">
							Dein Änderungswunsch vom {date(w.createdAt)} · {w.status === 'open'
								? 'die IT hat noch nicht geantwortet'
								: 'beantwortet'}
						</p>
						<p class="text">{w.text}</p>
						{#if w.answer}
							<p class="label">Antwort der IT</p>
							<p class="text">{w.answer}</p>
						{/if}
					</div>
				{/each}

				<div class="actions">
					{#if r.locked}
						<span class="state ok">Bestätigt und in Arbeit</span>
					{:else if r.agreed}
						<span class="state ok">✓ Passt</span>
						<form method="POST" action="?/zuruecknehmen">
							<input type="hidden" name="mappingId" value={r.id} />
							<button class="link" type="submit">
								Doch nicht<span class="visually-hidden">: {r.sourcePath}</span>
							</button>
						</form>
					{:else}
						<form method="POST" action="?/passt">
							<input type="hidden" name="mappingId" value={r.id} />
							<button class="btn" type="submit">
								Passt<span class="visually-hidden">: {r.sourcePath}</span>
							</button>
						</form>
					{/if}
					{#if !r.locked}
						<details open={form?.wishFor === r.id}>
							<summary>
								{r.wishes.length > 0 ? 'Weiteren Wunsch melden' : 'Änderung wünschen'}<span
									class="visually-hidden"
								>
									: {r.sourcePath}
								</span>
							</summary>
							<form method="POST" action="?/wunsch" class="wishform">
								<input type="hidden" name="mappingId" value={r.id} />
								<label>
									Was soll anders sein?
									<textarea
										name="text"
										rows="3"
										maxlength="2000"
										required
										aria-invalid={form?.wishFor === r.id ? 'true' : undefined}
										aria-describedby={form?.wishFor === r.id ? `e-${r.id}` : `h-${r.id}`}
										>{form?.wishFor === r.id ? form.wishText : ''}</textarea
									>
								</label>
								{#if form?.wishFor === r.id}
									<p class="err" id="e-{r.id}" role="alert">{form.wishError}</p>
								{:else}
									<p class="muted small" id="h-{r.id}">
										Zum Beispiel: anderer Name, eigener Kanal für einen Unterordner, gehört zu einer
										anderen Abteilung.
									</p>
								{/if}
								<div><button class="btn btn-secondary" type="submit">An die IT senden</button></div>
							</form>
						</details>
					{/if}
				</div>
			</section>
		{/each}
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
	.lead {
		max-width: 70ch;
		margin: 0 0 16px;
	}
	.small {
		font-size: 13px;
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
	.row {
		margin-bottom: 12px;
	}
	.row.done {
		border-color: var(--ok);
	}
	.pair {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		gap: 8px 16px;
		align-items: start;
	}
	.arrow {
		font-size: 20px;
		padding-top: 18px;
		color: var(--text-muted);
	}
	.label {
		font-size: 12px;
		color: var(--text-muted);
		margin: 0 0 2px;
	}
	.path {
		margin: 0;
		font-weight: 600;
		word-break: break-word;
	}
	.pair .small {
		margin: 2px 0 0;
	}
	.flag,
	.err {
		color: var(--danger);
		font-size: 13.5px;
	}
	.wish {
		border-left: 3px solid var(--border-strong);
		padding: 2px 0 2px 12px;
		margin-top: 12px;
	}
	.text {
		margin: 0 0 6px;
		white-space: pre-wrap;
		word-break: break-word;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 16px;
		align-items: start;
		margin-top: 14px;
	}
	.state {
		min-height: 40px;
		display: inline-flex;
		align-items: center;
		font-weight: 600;
	}
	.state.ok {
		color: var(--ok);
	}
	.link {
		background: none;
		border: 0;
		padding: 0;
		min-height: 40px;
		font: inherit;
		font-size: 14px;
		color: var(--accent);
		text-decoration: underline;
		cursor: pointer;
	}
	details {
		flex: 1 1 320px;
	}
	summary {
		cursor: pointer;
		min-height: 40px;
		display: inline-flex;
		align-items: center;
		color: var(--accent);
		text-decoration: underline;
		font-size: 14px;
	}
	.wishform {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 6px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-muted);
	}
	textarea {
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 8px 10px;
		font: inherit;
		font-size: 14px;
		background: var(--surface);
		color: var(--text);
		resize: vertical;
	}
	.wishform p {
		margin: 0;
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
	@media (max-width: 640px) {
		.pair {
			grid-template-columns: 1fr;
		}
		.arrow {
			padding: 0;
		}
	}
</style>
