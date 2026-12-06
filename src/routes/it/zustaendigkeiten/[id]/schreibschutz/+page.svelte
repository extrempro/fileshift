<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Chip from '#lib/components/Chip.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { stay } from '#lib/forms.ts';
	import { MAX_SKIP_REASON } from '#lib/move.ts';
	import { RETENTION_MONTHS } from '#lib/purge.ts';
	import { LOCK_MODE_OF_STEP, LOCK_STEPS } from '#lib/write-lock.ts';
	let { data, form } = $props();
	const id = $derived(data.area.id);
	const file = $derived(data.kept ? `fileshift-schreibschutz-${data.kept.token}.sh` : '');
	const when = (d: Date | null) =>
		d ? new Date(d).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '';
	const doneAt = $derived<Record<number, Date | null>>({
		1: null,
		2: null,
		3: data.state.probeAt,
		4: data.state.lockedAt,
		5: data.state.checkedAt
	});
	const count = $derived(data.kept?.count ?? data.folders.length);
	const ro = $derived(!data.isAdmin);
	const locked = $derived(!!data.state.lockedAt);
</script>

<svelte:head><title>Schreibschutz {data.area.name} · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<p class="crumb">
			<a href={resolve('/it/zustaendigkeiten/[id]', { id })}>Bereich {data.area.name}</a> ›
			<a href={resolve('/it/zustaendigkeiten/[id]/umzug', { id })}>Umzug</a> › Schreibschutz
		</p>
		<h1>Schreibschutz – Schritt für Schritt</h1>
		<p class="lead">
			Am Tag des Umzugs darf in den alten Ordnern des Bereichs niemand mehr etwas ändern, sonst
			fehlt es nach dem letzten Lauf in Teams. fileshift schreibt dafür ein Skript; du führst es per
			SSH auf der NAS aus. Es setzt an jedem Ordner einen Eintrag „Schreiben verweigern“. Lesen
			bleibt möglich, die vorhandenen Rechte bleiben, wie sie sind.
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
		<strong>Der Schreibschutz steht</strong> (gesetzt {when(data.state.lockedAt)}, geprüft
		{when(data.state.checkedAt)}).
		<span class="next-step">
			<a class="btn" href={resolve('/it/zustaendigkeiten/[id]/umzug', { id })}>
				Weiter in der Checkliste
			</a>
		</span>
		{#if data.area.phase === 'done'}
			Der Umzug ist abgeschlossen; die alten Ordner bleiben {RETENTION_MONTHS} Monate schreibgeschützt
			stehen und werden dann gelöscht.
		{:else}
			Du kannst den Stand des Bereichs jetzt auf „Tag des Umzugs“ setzen. Nach „abgeschlossen“
			bleiben die alten Ordner {RETENTION_MONTHS} Monate schreibgeschützt stehen und werden dann gelöscht.
		{/if}
	</p>
{:else if data.unlockedAt && !data.kept}
	<p class="note">Der Schreibschutz wurde am {when(data.unlockedAt)} aufgehoben.</p>
{/if}

<ol class="steps">
	{#each LOCK_STEPS as s (s.nr)}
		{@const state = s.nr < data.step ? 'done' : s.nr === data.step ? 'now' : 'later'}
		{@const mode = LOCK_MODE_OF_STEP[s.nr]}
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
					<p class="small">
						Die Angaben zur NAS stehen unter
						<a href={resolve('/it/einstellungen')}>Einstellungen</a> › „Neue Ablage auf der NAS“.
					</p>
				{:else if state !== 'later'}
					<p>
						Geschützt {count === 1 ? 'wird' : 'werden'} <strong>{count}</strong>
						Ordner dieses Bereichs. Verweigert wird das Schreiben für
						<code>{data.principal}</code>.
					</p>
					<details>
						<summary>Welche Ordner?</summary>
						<ul class="plain">
							{#each data.folders as f (f)}<li><code>{f}</code></li>{/each}
						</ul>
					</details>
					<p class="small">
						Wer in dieser Gruppe ist, kann in den Ordnern nichts mehr anlegen, ändern oder löschen,
						auch Administratoren nicht, bis du den Schutz aufhebst. Leg vorher einen Schnappschuss
						der Freigabe an.
					</p>
					{#if data.warnings.length > 0}
						<div class="note warn" role="alert">
							<strong>Ordner anderer Bereiche würden mitgesperrt:</strong>
							<ul>
								{#each data.warnings as w (w)}<li>{w}</li>{/each}
							</ul>
							Der Eintrag gilt auch für alles darunter. Sperr erst, wenn diese Bereiche ihren eigenen
							Schreibschutz haben oder am Tag des Umzugs sind, oder setz ihn in Schritt 2 mit Grund trotzdem.
						</div>
					{/if}
				{/if}
			{/if}

			{#if s.nr === 2 && state !== 'later'}
				{#if data.kept?.stale}
					<p class="note warn">
						Seit dem Erzeugen haben sich die Ordner des Bereichs oder die Einstellungen geändert.
						Bitte erzeuge das Skript neu.
					</p>
				{/if}
				{#if !locked && !ro}
					<form method="POST" action="?/skript" class="stack" use:enhance={stay}>
						{#if data.warnings.length > 0 && !(data.kept && !data.kept.stale)}
							<label class="check">
								<input type="checkbox" name="ueberspringen" value="1" />
								Trotzdem sperren, auch die Ordner der anderen Bereiche (siehe Schritt 1)
							</label>
							{#if form?.lockSkipError}<p class="err" role="alert">{form.lockSkipError}</p>{/if}
							<label class="reason">
								Grund
								<input
									type="text"
									name="grund"
									maxlength={MAX_SKIP_REASON}
									value={form?.lockReason ?? ''}
									aria-invalid={form?.lockReasonError ? 'true' : undefined}
								/>
							</label>
							{#if form?.lockReasonError}<p class="err" role="alert">{form.lockReasonError}</p>{/if}
						{/if}
						<div>
							<button
								class="btn"
								class:btn-secondary={!!data.kept && !data.kept.stale}
								type="submit"
							>
								{data.kept ? 'Skript neu erzeugen' : 'Skript erzeugen'}
							</button>
						</div>
					</form>
				{/if}
				{#if data.kept && !data.kept.stale}
					<ol class="sub">
						<li>
							<a
								class="btn btn-secondary"
								href={resolve('/it/zustaendigkeiten/[id]/schreibschutz/skript', { id })}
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
						<li>Behalte die Datei auf der NAS: Mit ihr hebst du den Schutz später wieder auf.</li>
					</ol>
				{/if}
			{/if}

			{#if mode && state === 'now' && data.kept}
				{#if s.nr === 3}
					<p>Der Probelauf ändert nichts. Er zeigt, welche Ordner geschützt würden.</p>
				{:else if s.nr === 4}
					<p>
						<strong>Jetzt wird der Schreibschutz gesetzt.</strong> Sag dem Bereich vorher Bescheid. Ein
						zweiter Lauf ändert nichts mehr.
					</p>
				{:else}
					<p>
						Die Prüfung ändert nichts. Sie sieht nach, ob der Eintrag an jedem Ordner selbst steht.
					</p>
				{/if}
				<pre><code>sudo sh {file} {mode}</code></pre>
				<p class="small">
					Die Zahlen in der Zeile „ERGEBNIS“ bedeuten: Ordner in Ordnung · Ordner fehlt · Fehler.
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

{#if locked && data.kept && data.area.phase !== 'done'}
	<details class="card abort">
		<summary>Nur bei Abbruch des Umzugs: Schreibschutz aufheben</summary>
		<p>
			Nicht Teil des normalen Ablaufs. Du brauchst es nur, wenn der Umzug abgebrochen oder
			verschoben wird und der Bereich am alten Ort weiterarbeiten muss, oder wenn die falschen
			Ordner gesperrt sind. Das Skript entfernt genau den Eintrag, den es gesetzt hat; alles andere
			bleibt, wie es ist. Ordner, die inzwischen in die neue Ablage verschoben wurden, zählen als
			erledigt.
		</p>
		<pre><code>sudo sh {file} unlock</code></pre>
		{#if !ro}
			<form method="POST" action="?/ergebnis" class="stack" use:enhance={stay} data-clear>
				<input type="hidden" name="mode" value="unlock" />
				<label>
					Letzte Zeile der Ausgabe („ERGEBNIS …“) hier einfügen
					<textarea name="text" rows="2" maxlength="2000" required spellcheck="false"></textarea>
				</label>
				<div><button class="btn btn-secondary" type="submit">Aufheben bestätigen</button></div>
			</form>
		{/if}
	</details>
{/if}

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
	.abort {
		margin-top: 12px;
	}
	.reason {
		max-width: 520px;
	}
	.abort summary {
		min-height: 28px;
	}
	.abort[open] summary {
		margin-bottom: 10px;
	}
	.next-step {
		display: block;
		margin-top: 10px;
	}
</style>
