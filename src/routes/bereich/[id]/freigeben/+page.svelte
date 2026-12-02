<script lang="ts">
	import { resolve } from '$app/paths';
	let { data, form } = $props();
	const id = $derived(data.area.id);
	const links = $derived({
		1: resolve('/bereich/[id]', { id }),
		2: resolve('/bereich/[id]/dateien', { id }),
		3: resolve('/bereich/[id]/zugriff', { id }),
		4: resolve('/bereich/[id]/sonderfaelle', { id })
	});
	const date = (d: Date) =>
		new Date(d).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
	const missing = $derived(data.owners.filter((o) => !o.releasedAt).length);
</script>

<svelte:head><title>{data.area.name} · Freigeben · fileshift</title></svelte:head>

<h2>5. Freigeben</h2>
<p class="lead">
	Mit der Freigabe sagst du der IT: So soll es umziehen. Danach legt die IT die Teams an und plant
	den Umzug. Freigeben geht erst, wenn die vier Schritte davor fertig sind.
</p>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
{#if form?.error}<p class="note bad" role="alert">{form.error}</p>{/if}

<section class="card">
	<h3>Stand der Schritte</h3>
	<ul class="steps">
		{#each data.checklist.steps as s (s.nr)}
			<li>
				<span class="mark" class:ok={s.ok} aria-hidden="true">{s.ok ? '✓' : '○'}</span>
				<span>
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
					<a href={links[s.nr]}>{s.nr}. {s.label}</a>
					<span class="visually-hidden">{s.ok ? 'fertig' : 'noch nicht fertig'}:</span>
					<span class="muted small block">{s.detail}</span>
				</span>
			</li>
		{/each}
	</ul>
</section>

<section class="card">
	<h3>Freigabe</h3>
	{#if data.owners.length === 0}
		<p>
			Für diesen Bereich ist noch niemand verantwortlich. Die IT muss zuerst eine Person eintragen.
		</p>
	{:else}
		<ul class="owners">
			{#each data.owners as o (o.displayName)}
				<li>
					<strong>{o.displayName}</strong>{o.me ? ' (du)' : ''}:
					{#if o.releasedAt}
						<span class="good">freigegeben am {date(o.releasedAt)}</span>
					{:else}
						<span class="muted">noch nicht freigegeben</span>
					{/if}
				</li>
			{/each}
		</ul>
		{#if data.area.shared && missing > 0 && missing < data.owners.length}
			<p class="muted small">
				Gemeinsamer Bereich: Er gilt erst als freigegeben, wenn alle Verantwortlichen freigegeben
				haben.
			</p>
		{/if}
	{/if}

	{#if !data.canRelease}
		<p class="muted">
			Du bist Vertretung. Du kannst alles vorbereiten; freigeben kann nur, wer verantwortlich ist.
		</p>
	{:else if data.mine}
		<form method="POST" action="?/zuruecknehmen">
			<button class="btn btn-secondary" type="submit">Meine Freigabe zurücknehmen</button>
			<span class="muted small">Dann lassen sich die Entscheidungen wieder ändern.</span>
		</form>
	{:else if data.checklist.ready}
		<form method="POST" action="?/freigeben" class="release">
			<label class="check">
				<input type="checkbox" name="bestaetigt" value="1" required />
				<span>
					Ich habe die Struktur, den Zugriff und die Sonderfälle geprüft und gebe den Bereich „{data
						.area.name}“ für den Umzug frei.
				</span>
			</label>
			<div><button class="btn" type="submit">Bereich freigeben</button></div>
		</form>
	{:else}
		<p class="bad">Freigeben geht noch nicht: Oben sind noch nicht alle Schritte fertig.</p>
	{/if}
</section>

<style>
	h2 {
		margin: 0 0 6px;
	}
	h3 {
		margin: 0 0 8px;
		font-size: 16px;
	}
	.lead {
		max-width: 76ch;
		margin: 0 0 16px;
	}
	.small {
		font-size: 13px;
	}
	.block {
		display: block;
	}
	section {
		margin-bottom: 16px;
	}
	.steps,
	.owners {
		list-style: none;
		margin: 0 0 12px;
		padding: 0;
	}
	.steps li {
		display: flex;
		gap: 12px;
		align-items: flex-start;
		padding: 8px 0;
		border-top: 1px solid var(--border);
	}
	.steps li:first-child {
		border-top: 0;
	}
	.mark {
		display: inline-grid;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		border: 1px solid var(--border-strong);
		color: var(--text-muted);
		flex: none;
	}
	.mark.ok {
		border-color: var(--ok);
		color: var(--ok);
	}
	.owners li {
		padding: 4px 0;
	}
	.good {
		color: var(--ok);
	}
	.bad {
		color: var(--danger);
	}
	.release {
		display: flex;
		flex-direction: column;
		gap: 12px;
		max-width: 640px;
	}
	.check {
		display: flex;
		gap: 10px;
		align-items: flex-start;
	}
	.check input {
		margin-top: 4px;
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
