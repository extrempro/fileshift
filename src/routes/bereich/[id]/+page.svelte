<script lang="ts">
	import PathLabel from '#lib/components/PathLabel.svelte';
	import { userPath } from '#lib/path-display.ts';
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import Chip from '#lib/components/Chip.svelte';
	import SubFolders from '#lib/components/SubFolders.svelte';
	import TeamsPreview from '#lib/components/TeamsPreview.svelte';
	import Why from '#lib/components/Why.svelte';
	import { resolve } from '$app/paths';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	import { describeTargetPlain } from '#lib/mapping.ts';
	import { shareName } from '#lib/findings.ts';
	let { data, form } = $props();
	const open = $derived(data.rows.filter((r) => !r.agreed && !r.openWish && !r.locked).length);
	const date = (d: Date) => new Date(d).toLocaleDateString('de-DE');
</script>

<svelte:head><title>{data.area.name} · Struktur prüfen · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h2>1. Struktur prüfen</h2>
		<p class="lead">
			Hier siehst du, wohin eure Ordner umziehen sollen. Sag uns je Ordner, ob der neue Ort passt.
			Wenn nicht, schreib kurz, was anders sein soll; die IT meldet sich.
		</p>
	</div>
</header>

<Why step={1} />

{#if data.rows.length > 0}
	<section class="card">
		<h3>So sieht es in Teams aus</h3>
		<p class="muted small">
			Alle eure Ordner auf einen Blick: links der neue Ort, rechts der bisherige Ordner. Darunter
			bestätigst du jeden Ordner einzeln.
		</p>
		<TeamsPreview preview={data.preview} shareName={shareName(data.help.shareName)} />
	</section>
{/if}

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
				<form method="POST" action="?/allesPasst" use:enhance={stay}>
					<button class="btn btn-secondary" type="submit">
						Alle {open} offenen Ordner passen
					</button>
				</form>
			{/if}
		</div>

		{#each data.rows as r (r.id)}
			{@const t = describeTargetPlain(r.target, shareName(data.help.shareName))}
			<section class="card row" class:done={r.agreed}>
				<div class="pair">
					<div>
						<p class="label">Bisher</p>
						<PathLabel
							path={r.sourcePath}
							sourceName={r.sourceName}
							strong
							copy={userPath(data.userPaths[r.sourceName], r.sourcePath)}
						/>
						{#if r.filesTotal !== null && r.bytesTotal !== null}
							<p class="muted small">
								{formatNumber(r.filesTotal)} Dateien · {formatBytes(r.bytesTotal)}
							</p>
						{/if}
						{#if !r.missing}
							<SubFolders
								endpoint={resolve('/bereich/[id]/ordner', { id: data.area.id })}
								sourceId={r.sourceId}
								path={r.sourcePath}
							/>
						{/if}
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

				<div class="buttons decide">
					{#if r.locked}
						<Chip kind="work" label="Bestätigt und in Arbeit" />
					{:else if r.agreed}
						<Chip kind="done" label="Passt" />
						<form method="POST" action="?/zuruecknehmen" use:enhance={stay}>
							<input type="hidden" name="mappingId" value={r.id} />
							<button class="link" type="submit">
								Doch nicht<span class="visually-hidden">: {r.sourcePath}</span>
							</button>
						</form>
					{:else}
						<form method="POST" action="?/passt" use:enhance={stay}>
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
							<form
								method="POST"
								action="?/wunsch"
								class="stack wishform"
								use:enhance={stay}
								data-clear
							>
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
		padding-top: 14px;
		color: var(--text-muted);
	}
	.path {
		margin: 0;
		font-weight: 600;
		word-break: break-word;
	}
	.pair .small {
		margin: 2px 0 0;
	}
	.wish {
		border-left: 3px solid var(--border-strong);
		padding: 2px 0 2px 12px;
		margin-top: 12px;
	}
	.decide {
		margin-top: 14px;
		align-items: flex-start;
	}
	.decide details {
		flex: 1 1 320px;
		border: 0;
		padding: 0;
		background: none;
	}
	.decide summary {
		min-height: 40px;
		display: inline-flex;
		align-items: center;
	}
	.wishform {
		margin-top: 8px;
	}
	.label {
		margin: 0 0 4px;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-muted);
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
