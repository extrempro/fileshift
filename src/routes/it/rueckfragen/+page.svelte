<script lang="ts">
	import { resolve } from '$app/paths';
	import { ruleInfo } from '#lib/findings.ts';
	import { REQUEST_KIND_LABEL, REQUEST_STATUS_LABEL } from '#lib/requests.ts';
	let { data, form } = $props();
	const when = (d: Date) =>
		new Date(d).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
	const allLink = resolve('/it/rueckfragen') + '?alle=1';
</script>

<svelte:head><title>Rückfragen · fileshift</title></svelte:head>

<div class="head">
	<p class="muted small">
		Änderungswünsche und Fragen aus den Bereichen. Eine Antwort erscheint im Bereich bei der
		betroffenen Zeile.
	</p>
	<h1>Rückfragen</h1>
</div>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}

<p class="small">
	{#if data.all}
		<a href={resolve('/it/rueckfragen')}>Nur offene und beantwortete zeigen</a>
	{:else}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
		<a href={allLink}>Auch erledigte zeigen</a>
	{/if}
</p>

{#each data.requests as r (r.id)}
	<section class="card">
		<div class="top">
			<div>
				<strong>{REQUEST_KIND_LABEL[r.kind] ?? r.kind}</strong>
				<span class="muted">
					· <a href={resolve('/it/zustaendigkeiten/[id]', { id: r.areaId })}>{r.areaName}</a>
					· {r.createdByName ?? 'unbekannt'} · {when(r.createdAt)}
				</span>
			</div>
			<span class="tag" class:open={r.status === 'open'}>
				{REQUEST_STATUS_LABEL[r.status] ?? r.status}
			</span>
		</div>
		{#if r.mappingId}
			<p class="small">
				Betrifft: <a href={resolve('/it/mapping/[id]', { id: r.mappingId })}>{r.mappingPath}</a>
			</p>
		{:else if r.rule}
			<p class="small">Betrifft: {ruleInfo(r.rule).label} (Schritt „Dateien bereinigen“)</p>
		{:else if r.kind === 'change'}
			<p class="small muted">Die betroffene Zeile im Mapping gibt es nicht mehr.</p>
		{/if}
		<p class="text">{r.text}</p>
		{#if r.answer}
			<p class="label">Antwort</p>
			<p class="text">{r.answer}</p>
		{/if}

		{#if data.isAdmin && r.status !== 'closed'}
			<form method="POST" action="?/antworten" class="answer">
				<input type="hidden" name="id" value={r.id} />
				<label>
					{r.answer ? 'Antwort ändern' : 'Antwort an den Bereich'}
					<textarea
						name="answer"
						rows="2"
						maxlength="2000"
						required
						aria-invalid={form?.answerFor === r.id ? 'true' : undefined}
						aria-describedby={form?.answerFor === r.id ? `e-${r.id}` : undefined}
						>{form?.answerFor === r.id ? form.answerText : (r.answer ?? '')}</textarea
					>
				</label>
				{#if form?.answerFor === r.id}
					<p class="err" id="e-{r.id}" role="alert">{form.answerError}</p>
				{/if}
				<div class="buttons">
					<button class="btn" type="submit">Antwort speichern</button>
				</div>
			</form>
			<form method="POST" action="?/erledigt" class="close">
				<input type="hidden" name="id" value={r.id} />
				<button class="btn btn-secondary" type="submit">Erledigt</button>
				<span class="muted small">Blendet die Rückfrage hier und im Bereich aus.</span>
			</form>
		{/if}
	</section>
{:else}
	<section class="card"><p class="muted">Keine Rückfragen.</p></section>
{/each}

<style>
	.head {
		margin-bottom: 16px;
	}
	.head p {
		margin: 0 0 4px;
	}
	.small {
		font-size: 13px;
	}
	section {
		margin-bottom: 14px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		justify-content: space-between;
	}
	.tag {
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		padding: 3px 10px;
		font-size: 12.5px;
	}
	.tag.open {
		border-color: var(--warn);
		color: var(--warn);
	}
	.text {
		white-space: pre-wrap;
		word-break: break-word;
		margin: 8px 0;
	}
	.label {
		font-size: 12px;
		color: var(--text-muted);
		margin: 10px 0 0;
	}
	.answer {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 10px;
	}
	.close {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		align-items: center;
		margin-top: 8px;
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
	.err {
		color: var(--danger);
		font-size: 13px;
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
</style>
