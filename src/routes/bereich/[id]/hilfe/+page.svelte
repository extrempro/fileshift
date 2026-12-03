<script lang="ts">
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import { resolve } from '$app/paths';
	import Chip from '#lib/components/Chip.svelte';
	import { HELP_STEPS, helpReferenceLabel, helpStepLabel } from '#lib/area-help.ts';
	let { data, form } = $props();
	const date = (d: Date) => new Date(d).toLocaleDateString('de-DE');
	const chosen = $derived(form?.step ?? data.step);
	const id = $derived(data.area.id);
	const back = $derived(
		[
			'',
			resolve('/bereich/[id]', { id }),
			resolve('/bereich/[id]/dateien', { id }),
			resolve('/bereich/[id]/zugriff', { id }),
			resolve('/bereich/[id]/sonderfaelle', { id }),
			resolve('/bereich/[id]/freigeben', { id })
		][data.step]
	);
</script>

<svelte:head><title>{data.area.name} · Hilfe von der IT · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h2>Hilfe von der IT</h2>
		<p class="lead">
			Du kommst an einer Stelle nicht weiter oder bist unsicher? Schreib der IT. Die Antwort
			erscheint auf dieser Seite. Deine bisherigen Eingaben bleiben gespeichert.
		</p>
	</div>
	{#if back}
		<div class="actions">
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
			<a class="btn btn-secondary" href={back}>
				<span aria-hidden="true">←</span> Zurück zu Schritt {data.step}
			</a>
		</div>
	{/if}
</header>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}

<section class="card">
	<h3>Neue Bitte um Hilfe</h3>
	<form method="POST" action="?/senden" class="stack" use:enhance={stay} data-clear>
		<label>
			Worum geht es?
			<select name="step" value={String(chosen)}>
				{#each HELP_STEPS as s (s)}
					<option value={String(s)}>{helpStepLabel(s)}</option>
				{/each}
			</select>
		</label>
		<label>
			Wobei brauchst du Hilfe?
			<textarea
				name="text"
				rows="4"
				maxlength="2000"
				required
				aria-invalid={form?.error ? 'true' : undefined}
				aria-describedby={form?.error ? 'e-text' : 'h-text'}>{form?.text ?? ''}</textarea
			>
		</label>
		{#if form?.error}
			<p class="err" id="e-text" role="alert">{form.error}</p>
		{:else}
			<p class="muted small" id="h-text">
				Schreib am besten dazu, um welchen Ordner oder welche Person es geht.
			</p>
		{/if}
		<div><button class="btn" type="submit">An die IT senden</button></div>
	</form>
	{#if data.help.contact}
		<p class="special"><strong>Ansprechperson:</strong> {data.help.contact}</p>
	{/if}
</section>

<section class="card">
	<h3>Deine Bitten und die Antworten</h3>
	{#if data.requests.length === 0}
		<p class="muted">Aus diesem Bereich hat noch niemand um Hilfe gebeten.</p>
	{:else}
		<ul class="list">
			{#each data.requests as r (r.id)}
				<li>
					<div class="top">
						<span class="label">{helpReferenceLabel(r.rule)} · {date(r.createdAt)}</span>
						<Chip
							kind={r.status === 'open' ? 'wait' : 'done'}
							label={r.status === 'open' ? 'noch keine Antwort' : 'beantwortet'}
						/>
					</div>
					<p class="text">{r.text}</p>
					{#if r.answer}
						<p class="label">Antwort der IT</p>
						<p class="text">{r.answer}</p>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.special {
		white-space: pre-line;
		margin: 14px 0 0;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.list li {
		border-left: 3px solid var(--border-strong);
		padding: 2px 0 2px 12px;
	}
	.list li + li {
		margin-top: 16px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 12px;
		align-items: center;
		justify-content: space-between;
	}
	.label {
		margin: 0 0 4px;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-muted);
	}
	.text {
		margin: 0 0 6px;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
</style>
