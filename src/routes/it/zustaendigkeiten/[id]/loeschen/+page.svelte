<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Chip from '#lib/components/Chip.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { stay } from '#lib/forms.ts';
	import { formatDay } from '#lib/move.ts';
	import { PURGE_MODE_OF_STEP, PURGE_STEPS, RETENTION_MONTHS } from '#lib/purge.ts';
	let { data, form } = $props();
	const id = $derived(data.area.id);
	const file = $derived(data.kept ? `fileshift-loeschen-${data.kept.token}.sh` : '');
	const when = (d: Date | null) =>
		d ? new Date(d).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '';
	const doneAt = $derived<Record<number, Date | null>>({
		1: null,
		2: null,
		3: data.state.probeAt,
		4: data.state.purgedAt,
		5: data.state.checkedAt
	});
	const count = $derived(data.kept?.count ?? data.folders.length);
	const ro = $derived(!data.isAdmin);
	const purged = $derived(!!data.state.purgedAt);
</script>

<svelte:head><title>Alte Ordner löschen {data.area.name} · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<p class="crumb">
			<a href={resolve('/it/zustaendigkeiten/[id]', { id })}>Bereich {data.area.name}</a> ›
			<a href={resolve('/it/zustaendigkeiten/[id]/umzug', { id })}>Umzug</a> › Alte Ordner löschen
		</p>
		<h1>Alte Ordner löschen – Schritt für Schritt</h1>
		<p class="lead">
			Nach dem Umzug bleiben die alten Ordner {RETENTION_MONTHS} Monate schreibgeschützt stehen, damit
			man dort noch nachschlagen kann. Danach löschst du sie mit einem Skript, das fileshift schreibt
			und du per SSH auf der NAS ausführst. Es löscht nur Ordner, an denen noch der Schreibschutz von
			fileshift steht.
		</p>
	</div>
</header>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
{#if form?.error}
	<div class="note bad" role="alert">
		<strong>{form.error}</strong>
		{#if form.problems?.length}
			<ul>
				{#each form.problems as p (p)}<li>{p}</li>{/each}
			</ul>
		{/if}
	</div>
{/if}

{#if ro}
	<p class="note">Du kannst hier mitlesen. Die Schritte bestätigt die IT-Verwaltung.</p>
{/if}
{#if data.step === 6}
	<p class="note ok">
		<strong>Die alten Ordner sind gelöscht</strong> (gelöscht {when(data.state.purgedAt)}, geprüft
		{when(data.state.checkedAt)}).
		<span class="next-step">
			<a class="btn" href={resolve('/it/zustaendigkeiten/[id]/umzug', { id })}>
				Weiter in der Checkliste
			</a>
		</span>
	</p>
{:else if data.dueAt}
	<p class="note">
		Abgeschlossen am {formatDay(data.doneAt)}. Löschen ist ab {formatDay(data.dueAt)} möglich.
	</p>
{/if}

<ol class="steps">
	{#each PURGE_STEPS as s (s.nr)}
		{@const state = s.nr < data.step ? 'done' : s.nr === data.step ? 'now' : 'later'}
		{@const mode = PURGE_MODE_OF_STEP[s.nr]}
		<li class="card step {state}" aria-current={state === 'now' ? 'step' : undefined}>
			<div class="card-head">
				<h2><span class="nr" aria-hidden="true">{s.nr}</span> {s.label}</h2>
				{#if state === 'done'}
					<Chip kind="done" label={doneAt[s.nr] ? `erledigt ${when(doneAt[s.nr])}` : 'erledigt'} />
				{:else if state === 'now'}
					<Chip kind="work" label="jetzt dran" />
				{:else}
					<Chip kind="open" label="kommt noch" />
				{/if}
			</div>

			{#if s.nr === 1}
				{#if data.problems.length > 0}
					<ul>
						{#each data.problems as p (p)}<li>{p}</li>{/each}
					</ul>
				{:else if state !== 'later'}
					<p>
						Gelöscht {count === 1 ? 'wird' : 'werden'} <strong>{count}</strong>
						Ordner mit allem, was darin liegt. Es sind dieselben Ordner, die der Schreibschutz gesperrt
						hat.
					</p>
					<details>
						<summary>Welche Ordner?</summary>
						<ul class="plain">
							{#each data.folders as f (f)}<li><code>{f}</code></li>{/each}
						</ul>
					</details>
					<p class="small">
						Ein Ordner ohne den Schreibschutz von fileshift wird nicht gelöscht, sondern im Ergebnis
						gemeldet. Ordner, die in die neue Ablage verschoben wurden, sind schon weg und zählen
						als erledigt.
					</p>
				{/if}
			{/if}

			{#if s.nr === 2 && state !== 'later'}
				{#if data.kept?.stale}
					<p class="note warn">
						Seit dem Erzeugen hat sich der Plan geändert. Bitte erzeuge das Skript neu.
					</p>
				{/if}
				{#if !purged && !ro}
					<p>
						<strong>Leg zuerst einen Schnappschuss der alten Freigaben an.</strong> Er ist der einzige
						Rückweg, falls doch noch etwas gebraucht wird.
					</p>
					<form method="POST" action="?/skript" use:enhance={stay}>
						<button class="btn" class:btn-secondary={!!data.kept && !data.kept.stale} type="submit">
							{data.kept ? 'Skript neu erzeugen' : 'Skript erzeugen'}
						</button>
					</form>
				{/if}
				{#if data.kept && !data.kept.stale}
					<ol class="sub">
						<li>
							<a
								class="btn btn-secondary"
								href={resolve('/it/zustaendigkeiten/[id]/loeschen/skript', { id })}
							>
								<Icon name="download" size={16} />
								{file} herunterladen
							</a>
						</li>
						<li>
							Kopiere die Datei auf die NAS, zum Beispiel in dein Home-Verzeichnis (mit File Station
							oder <code>scp</code>).
						</li>
						<li>
							Melde dich per SSH als Administrator an und vergleiche die Prüfsumme:
							<pre><code>sha256sum {file}</code></pre>
							Sie muss so lauten:
							<pre><code>{data.kept.hash}</code></pre>
							Stimmt sie nicht, ist die Datei unterwegs verändert worden: nicht ausführen.
						</li>
					</ol>
				{/if}
			{/if}

			{#if mode && state === 'now' && data.kept}
				{#if s.nr === 3}
					<p>Der Probelauf ändert nichts. Er zeigt, welche Ordner gelöscht würden.</p>
				{:else if s.nr === 4}
					<p>
						<strong>Jetzt werden die Ordner gelöscht.</strong> Das lässt sich nur über den Schnappschuss
						rückgängig machen. Ein zweiter Lauf ändert nichts mehr.
					</p>
				{:else}
					<p>Die Prüfung ändert nichts. Sie sieht nach, ob keiner der Ordner mehr da ist.</p>
				{/if}
				<pre><code>sudo sh {file} {mode}</code></pre>
				<p class="small">
					Die Zahlen in der Zeile „ERGEBNIS“ bedeuten: Ordner in Ordnung · ohne Schreibschutz
					übersprungen · Fehler.
				</p>
				{#if !ro}
					<form method="POST" action="?/ergebnis" class="stack" use:enhance={stay} data-clear>
						<input type="hidden" name="mode" value={mode} />
						<label>
							Letzte Zeile der Ausgabe („ERGEBNIS …“) hier einfügen
							<textarea name="text" rows="2" maxlength="2000" required spellcheck="false"
							></textarea>
						</label>
						<div><button class="btn" type="submit">Ergebnis prüfen</button></div>
					</form>
				{/if}
			{/if}
		</li>
	{/each}
</ol>

<style>
	.crumb {
		margin: 0 0 4px;
		font-size: 13px;
	}
	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.step h2 {
		margin: 0;
		font-size: 16px;
		display: flex;
		gap: 10px;
		align-items: center;
	}
	.nr {
		display: inline-grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 1.5px solid var(--border-strong);
		font-size: 13px;
	}
	.step.now {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.step.now .nr {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	.step.later {
		opacity: 0.75;
	}
	.step.later .card-head,
	.step.done:not(:has(p, ol, details)) .card-head {
		border-bottom: 0;
		margin-bottom: 0;
		padding-bottom: 0;
	}
	pre {
		margin: 6px 0;
		padding: 10px 12px;
		background: var(--neutral-soft);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		overflow-x: auto;
		font-size: 13px;
	}
	.sub {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding-left: 20px;
	}
	.plain {
		list-style: none;
		padding: 0;
		margin: 6px 0 10px;
	}
	textarea {
		font-family: ui-monospace, monospace;
	}
	details summary {
		cursor: pointer;
		color: var(--accent);
		font-weight: 600;
	}
	.next-step {
		display: block;
		margin-top: 10px;
	}
</style>
