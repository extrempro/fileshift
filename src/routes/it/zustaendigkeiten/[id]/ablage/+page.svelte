<script lang="ts">
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import { resolve } from '$app/paths';
	import Chip from '#lib/components/Chip.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { MOVE_STEPS } from '#lib/share-move.ts';
	let { data, form } = $props();
	const id = $derived(data.area.id);
	const file = $derived(data.kept ? `fileshift-ablage-${data.kept.token}.sh` : '');
	const when = (d: Date | null) =>
		d ? new Date(d).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '';
	const doneAt = $derived<Record<number, Date | null>>({
		1: null,
		2: data.state.snapshotAt,
		3: null,
		4: data.state.probeAt,
		5: data.state.runAt,
		6: data.state.checkAt,
		7: data.state.doneAt
	});
	const expected = $derived(data.kept?.count ?? data.count);
	const expectedRights = $derived(data.kept?.rights ?? data.rightCount);
	const nothing = $derived(data.count === 0 && !data.kept);
	const ro = $derived(!data.isAdmin);
</script>

<svelte:head><title>Neue Ablage {data.area.name} · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<p class="crumb">
			<a href={resolve('/it/zustaendigkeiten/[id]', { id })}>Bereich {data.area.name}</a> ›
			<a href={resolve('/it/zustaendigkeiten/[id]/umzug', { id })}>Umzug</a> › Neue Ablage
		</p>
		<h1>Neue Ablage – Schritt für Schritt</h1>
		<p class="lead">
			Dateien, die laut Schritt 4 nicht nach Teams umziehen, kommen in die neue Ablage auf der NAS.
			fileshift schreibt dafür ein Skript; du führst es per SSH auf der NAS aus. Diese Seite führt
			dich durch: Es ist immer nur der nächste Schritt offen, und jeder Schritt wird geprüft.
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

{#if nothing && data.problems.length === 0}
	<p class="note">In diesem Bereich kommt nichts in die neue Ablage. Hier ist nichts zu tun.</p>
{:else}
	{#if ro}
		<p class="note">Du kannst hier mitlesen. Die Schritte bestätigt die IT-Verwaltung.</p>
	{/if}
	{#if data.step === 8}
		<p class="note ok">
			<strong>Erledigt.</strong> Die Dateien liegen in der neuen Ablage, die Rechte sind gesetzt.
			<span class="next-step">
				<a class="btn" href={resolve('/it/zustaendigkeiten/[id]/umzug', { id })}>
					Weiter in der Checkliste
				</a>
			</span>
		</p>
	{/if}

	<ol class="steps">
		{#each MOVE_STEPS as s (s.nr)}
			{@const state = data.step > s.nr ? 'done' : data.step === s.nr ? 'now' : 'later'}
			<li class="card step {state}" aria-current={state === 'now' ? 'step' : undefined}>
				<div class="card-head">
					<h2><span class="nr">{s.nr}</span> {s.label}</h2>
					{#if state === 'done'}
						<Chip
							kind="done"
							label={doneAt[s.nr] ? `erledigt · ${when(doneAt[s.nr])}` : 'erledigt'}
						/>
					{:else if state === 'now'}
						<Chip kind="work" label="jetzt dran" />
					{:else}
						<Chip kind="open" label="später" />
					{/if}
				</div>

				{#if s.nr === 1 && state !== 'later'}
					<p>
						<strong>{expected}</strong>
						{expected === 1 ? 'Eintrag' : 'Einträge'} (Dateien und ganze Ordner) aus
						<strong>{data.areas.length}</strong>
						{data.areas.length === 1 ? 'Bereich' : 'Bereichen'}, dazu
						<strong>{expectedRights}</strong>
						{expectedRights === 1 ? 'Eintrag' : 'Einträgen'} mit Rechten am Bereichsordner.
						{#if data.target}Ziel auf der NAS: <code>{data.target}</code>{/if}
					</p>
					{#if data.problems.length > 0}
						<div class="note warn">
							<strong>Vorher zu klären:</strong>
							<ul>
								{#each data.problems as p (p)}<li>{p}</li>{/each}
							</ul>
							{#if data.unsafe.length > 0}
								<p class="small">Zum Beispiel: {data.unsafe.slice(0, 3).join(' · ')}</p>
							{/if}
							<p class="small">
								Angaben zur NAS: <a href={resolve('/it/einstellungen')}>Einstellungen</a>, Abschnitt
								„Neue Ablage auf der NAS“.
							</p>
						</div>
					{/if}
					{#if data.sourcePaths.length > 0}
						<p class="small">
							<strong>Bitte gegenprüfen</strong> – so erwartet das Skript die Quellen auf der NAS:
						</p>
						<ul class="small plain">
							{#each data.sourcePaths as p (p.name)}
								<li>{p.name}: <code>{p.path ?? 'unbekannt'}</code></li>
							{/each}
						</ul>
					{/if}
					{#if data.areas.length > 0}
						<h3>Gruppen im AD</h3>
						<p class="small">
							Die Rechte hängen an zwei Gruppen je Bereich. Leg sie im AD an und nimm die genannten
							Personen auf; das Skript trägt die Gruppen am Ordner ein, dazu die weiteren Einträge
							aus den Einstellungen (zum Beispiel die Administratoren). Der Ordner des Bereichs erbt
							nichts vom Hauptordner der Freigabe. Wer später dazukommt oder geht, wird nur noch in
							der Gruppe geändert.
						</p>
						<div class="scroll">
							<table>
								<thead>
									<tr><th>Bereich</th><th>Gruppe</th><th>Recht</th><th>Mitglieder</th></tr>
								</thead>
								<tbody>
									{#each data.areas as a (a.id)}
										{#each a.groups as g (g.name)}
											<tr>
												<td>{a.name}</td>
												<td><code>{g.name}</code></td>
												<td>{g.right === 'change' ? 'ändern' : 'lesen'}</td>
												<td>
													{#each g.members as m (m.sam)}
														<div>{m.displayName} <span class="muted">({m.sam})</span></div>
													{/each}
												</td>
											</tr>
										{/each}
									{/each}
								</tbody>
							</table>
						</div>
						{#if data.powerShell}
							<details>
								<summary>Als PowerShell-Befehle zum Kopieren</summary>
								<p class="small">
									Auf einem Rechner mit den AD-Werkzeugen. Die Gruppen entstehen im
									Standard-Container; ergänze <code>-Path</code>, wenn sie in eine bestimmte OU
									gehören.
								</p>
								<pre><code>{data.powerShell}</code></pre>
							</details>
						{/if}
						<details>
							<summary>Ordner der Bereiche ansehen</summary>
							<ul class="small plain">
								{#each data.areas as a (a.id)}
									<li>
										{a.name}: <code>{a.folder}</code> · {a.items}
										{a.items === 1 ? 'Eintrag' : 'Einträge'}
									</li>
								{/each}
							</ul>
						</details>
					{/if}
				{/if}

				{#if s.nr === 2 && state === 'now'}
					<ol>
						<li>
							Leg die Gruppen aus Schritt 1 im AD an und nimm die Mitglieder auf. Warte, bis die NAS
							sie kennt (in DSM bei den Einstellungen zur Domäne die Domänendaten aktualisieren).
						</li>
						<li>
							Leg in DSM im Paket „Snapshot Replication“ für jede Quell-Freigabe und für die neue
							Ablage einen Schnappschuss an. Damit lässt sich alles zurückholen, falls etwas
							schiefgeht.
						</li>
					</ol>
					{#if !ro}
						<form method="POST" action="?/snapshot" class="stack" use:enhance={stay}>
							<label class="check">
								<input type="checkbox" name="gruppen" value="1" required />
								Die Gruppen sind im AD angelegt und befüllt, und die NAS kennt sie.
							</label>
							<label class="check">
								<input type="checkbox" name="bestaetigt" value="1" required />
								Die Schnappschüsse sind angelegt.
							</label>
							<div><button class="btn" type="submit">Bestätigen und weiter</button></div>
						</form>
					{/if}
				{/if}

				{#if s.nr === 3 && state !== 'later'}
					{#if data.kept?.stale}
						<p class="note warn">
							Seit dem Erzeugen hat sich die Liste geändert (neuer Scan, andere Entscheidung oder
							andere Rechte). Bitte erzeuge das Skript neu.
						</p>
					{/if}
					{#if state === 'now' || !data.state.runAt}
						{#if !ro}
							<form method="POST" action="?/skript" use:enhance={stay}>
								<button
									class="btn"
									class:btn-secondary={!!data.kept && !data.kept.stale}
									type="submit"
								>
									{data.kept ? 'Skript neu erzeugen' : 'Skript erzeugen'}
								</button>
							</form>
						{/if}
					{/if}
					{#if data.kept && !data.kept.stale}
						<ol class="sub">
							<li>
								<a
									class="btn btn-secondary"
									href={resolve('/it/zustaendigkeiten/[id]/ablage/skript', { id })}
								>
									<Icon name="download" size={16} />
									{file} herunterladen
								</a>
							</li>
							<li>
								Kopiere die Datei auf die NAS, zum Beispiel in dein Home-Verzeichnis (mit File
								Station oder <code>scp</code>).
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

				{#if (s.nr === 4 || s.nr === 5 || s.nr === 6) && state === 'now'}
					{@const mode = s.nr === 4 ? 'probe' : s.nr === 5 ? 'run' : 'check'}
					{#if s.nr === 4}
						<p>Der Probelauf ändert nichts. Er zeigt, was das Skript tun würde, und zählt mit.</p>
					{:else if s.nr === 5}
						<p>
							<strong>Jetzt wird verschoben.</strong> Das Skript legt die Ordner der Bereiche an, schaltet
							dort die Vererbung von oben ab, setzt die Rechte und schreibt die Liesmich-Datei. Nur wenn
							das klappt, verschiebt es die Einträge; kennt die NAS eine Gruppe nicht, bricht es vorher
							ab. Verschobene Ordner und Dateien verlieren ihre mitgebrachten eigenen Rechte und erben
							nur noch vom Ordner des Bereichs; bei vielen Dateien dauert das. Bricht die Verbindung ab,
							starte es einfach noch einmal: Was schon verschoben ist, überspringt es.
						</p>
					{:else}
						<p>
							Die Prüfung ändert nichts. Sie sieht nach, ob alles am Ziel liegt, ob am Ordner des
							Bereichs genau die vorgesehenen Rechte stehen und ob darunter nichts mehr eigene
							Rechte hat.
						</p>
					{/if}
					<pre><code>sudo sh {file} {mode}</code></pre>
					<p>
						Erwartet wird als letzte Zeile der Ausgabe:
						<code>
							ERGEBNIS {mode}
							{data.kept?.token}
							{expected} 0 0 0 {mode === 'probe' ? 0 : expectedRights}
						</code>
					</p>
					<p class="small">
						Die Zahlen bedeuten: in Ordnung · {mode === 'check'
							? 'noch in der Quelle'
							: 'fehlt in der Quelle'}
						· Ziel schon belegt · Fehler · gesetzte Rechte (eins je Eintrag am Bereichsordner). Zeilen
						mit FEHLT, ZIEL BELEGT, FEHLER, RECHT ZU VIEL, ERBT NOCH oder EIGENE RECHTE in der Ausgabe
						nennen, was betroffen ist.
					</p>
					{#if !ro}
						<form method="POST" action="?/ergebnis" class="stack" use:enhance={stay}>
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

				{#if s.nr === 7 && state === 'now'}
					<ul>
						<li>
							Öffne die neue Ablage mit einem Konto aus einem der Bereiche und prüfe, ob der Ordner
							zu sehen ist und sich eine Datei öffnen lässt.
						</li>
						<li>
							Die Schnappschüsse aus Schritt 2 kannst du löschen, sobald die Bereiche bestätigt
							haben, dass alles da ist. Solange sie bestehen, wird in den Quellen kein Platz frei.
						</li>
						<li>Die Datei {file} kannst du von der NAS löschen.</li>
					</ul>
					{#if !ro}
						<form method="POST" action="?/abschluss" use:enhance={stay}>
							<button class="btn" type="submit">Abschließen</button>
						</form>
					{/if}
				{/if}
			</li>
		{/each}
	</ol>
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
		margin: 0 0 10px;
	}
	.check {
		display: flex;
		gap: 8px;
		align-items: center;
		font-weight: 400;
	}
	textarea {
		font-family: ui-monospace, monospace;
	}
	details {
		margin-top: 8px;
	}
	.next-step {
		display: block;
		margin-top: 10px;
	}
</style>
