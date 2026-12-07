<script lang="ts">
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import Why from '#lib/components/Why.svelte';
	import { resolve } from '$app/paths';
	import { QUIET_ALLOWED_WITHOUT_CLEANUP } from '#lib/area-help.ts';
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

<header class="page-head">
	<div>
		<h2>5. Freigeben</h2>
		<p class="lead">
			Mit der Freigabe sagst du der IT: So soll es umziehen. Danach legt die IT die Teams an und
			plant den Umzug. Freigeben geht erst, wenn die Schritte 1 bis 4 fertig sind.
		</p>
	</div>
</header>

<Why step={5} />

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
		<form method="POST" action="?/zuruecknehmen" use:enhance={stay}>
			<button class="btn btn-secondary" type="submit">Meine Freigabe zurücknehmen</button>
			<span class="muted small">Dann lassen sich die Entscheidungen wieder ändern.</span>
		</form>
	{:else if data.checklist.ready}
		<form method="POST" action="?/freigeben" class="release" use:enhance={stay}>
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

{#if data.released}
	<section class="card">
		<h3>So geht es jetzt weiter</h3>
		<ol class="after">
			<li>
				<strong>Die IT legt die Teams an.</strong> Als Besitzer siehst du das neue Team dann schon in
				Teams. Du darfst dich dort umsehen. Arbeite aber noch nicht darin und leg dort nichts ab: Eure
				Dateien kommen erst mit dem Umzug.
			</li>
			<li>
				<strong>Kopieren.</strong> Vor dem Umzugstag kopiert die IT eure Dateien und holt Änderungen
				nach. {data.cleanup
					? 'Ihr arbeitet auf dem Laufwerk ganz normal weiter; nur die Ordner aus Schritt 1 bitte nicht umbenennen oder verschieben.'
					: QUIET_ALLOWED_WITHOUT_CLEANUP}
			</li>
			<li>
				<strong>Umzugstag.</strong> Ab morgens ist das Laufwerk schreibgeschützt. Sobald die IT fertig
				ist, bekommen alle ihren Zugriff, und ihr arbeitet in Teams.
			</li>
		</ol>
	</section>
{/if}

<style>
	.after {
		margin: 0;
		padding-left: 20px;
		display: flex;
		flex-direction: column;
		gap: 8px;
		max-width: 75ch;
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
	.check input {
		margin-top: 4px;
	}
</style>
