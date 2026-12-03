<script lang="ts">
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import PageGuide from '#lib/components/PageGuide.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import { resolve } from '$app/paths';
	import { helpReferenceLabel } from '#lib/area-help.ts';
	import { REQUEST_KIND_LABEL, REQUEST_STATUS_LABEL } from '#lib/requests.ts';
	let { data, form } = $props();
	const when = (d: Date) =>
		new Date(d).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
	const allLink = resolve('/it/rueckfragen') + '?alle=1';
</script>

<svelte:head><title>Rückfragen · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Rückfragen</h1>
		<p class="lead">
			Änderungswünsche und Fragen aus den Bereichen. Eine Antwort erscheint im Bereich bei der
			betroffenen Zeile und unter „Hilfe von der IT“.
		</p>
	</div>
</header>

<PageGuide page="rueckfragen" href={resolve('/it')} />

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
		<div class="card-head">
			<div>
				<strong>{REQUEST_KIND_LABEL[r.kind] ?? r.kind}</strong>
				<span class="muted">
					· <a href={resolve('/it/zustaendigkeiten/[id]', { id: r.areaId })}>{r.areaName}</a>
					· {r.createdByName ?? 'unbekannt'} · {when(r.createdAt)}
				</span>
			</div>
			<Chip
				kind={r.status === 'open' ? 'wait' : 'done'}
				label={REQUEST_STATUS_LABEL[r.status] ?? r.status}
			/>
		</div>
		{#if r.mappingId}
			<p class="small">
				Betrifft: <a href={resolve('/it/mapping/[id]', { id: r.mappingId })}>{r.mappingPath}</a>
			</p>
		{:else if r.rule}
			<p class="small">Betrifft: {helpReferenceLabel(r.rule)}</p>
		{:else if r.kind === 'change'}
			<p class="small muted">Die betroffene Zeile im Mapping gibt es nicht mehr.</p>
		{/if}
		<p class="text">{r.text}</p>
		{#if r.answer}
			<p class="label">Antwort</p>
			<p class="text">{r.answer}</p>
		{/if}

		{#if data.isAdmin && r.status !== 'closed'}
			<form method="POST" action="?/antworten" class="answer" use:enhance={stay}>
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
			<form method="POST" action="?/erledigt" class="close" use:enhance={stay}>
				<input type="hidden" name="id" value={r.id} />
				<button class="btn btn-secondary" type="submit">Erledigt</button>
				<span class="muted small">Blendet die Rückfrage hier und im Bereich aus.</span>
			</form>
		{/if}
	</section>
{:else}
	<section class="card"><p class="muted">Keine Rückfragen.</p></section>
{/each}
