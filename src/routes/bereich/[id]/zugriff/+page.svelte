<script lang="ts">
	import { ACCESS_CHOICE_LABEL, ACCESS_ROLE_LABEL } from '#lib/access.ts';
	let { data, form } = $props();
	const p = $derived(data.progress);
	// Stabile Kennung je Ort für Anker und Feldnamen
	const anchor = (i: number) => `ort-${i + 1}`;
</script>

<svelte:head><title>{data.area.name} · Zugriff bestätigen · fileshift</title></svelte:head>

<h2>3. Zugriff bestätigen</h2>
<p class="lead">
	Wer soll am neuen Ort Zugriff haben? Die Listen zeigen, wer bisher auf die Ordner zugreifen
	konnte. Entscheide für jede Person: Besitzer, Mitglied, nur lesen oder kein Zugriff. In Teams gilt
	das für alles im Team oder Kanal; Rechte auf einzelne Unterordner gibt es dort nicht.
</p>

{#if data.spaces.length === 0}
	<section class="card">
		<p>In deinem Bereich zieht noch kein Ordner nach Teams um. Hier ist nichts zu tun.</p>
	</section>
{:else}
	<div class="progress">
		<p>
			<strong>{p.decided} von {p.people}</strong> Personen entschieden{p.done
				? '. Dieser Schritt ist fertig.'
				: '.'}
			{#if p.withoutOwner > 0 && p.pending === 0}
				<span class="bad">
					Es fehlt noch an {p.withoutOwner === 1 ? 'einem Ort' : `${p.withoutOwner} Orten`} ein Besitzer.
				</span>
			{/if}
		</p>
		<progress max={Math.max(1, p.people)} value={p.decided}>{p.decided} von {p.people}</progress>
	</div>
{/if}

<fieldset class="lockable" disabled={data.locked}>
	{#each data.spaces as s, i (s.key)}
		<section class="card space" id={anchor(i)}>
			<div class="top">
				<h3>{s.title}</h3>
				<span class="tag" class:open={s.pending > 0}>
					{s.pending > 0 ? `${s.pending} offen` : 'entschieden'}
				</span>
			</div>
			<p class="muted small">Bisher: {s.folders.join(' · ')}</p>

			{#if form?.space === s.key && form?.message}
				<p class="note ok" role="status">{form.message}</p>
			{/if}

			<ul class="hints">
				{#if s.kind === 'private'}
					<li>
						Einen privaten Kanal sehen nur die Personen in dieser Liste. Sie müssen auch im Team
						sein; das richtet fileshift beim Anlegen ein.
					</li>
				{/if}
				{#if s.rightsUnknown}
					<li>
						Die bisherigen Rechte dieser Ordner sind noch nicht bekannt. Füge die Personen von Hand
						hinzu oder warte auf die nächste Prüfung.
					</li>
				{/if}
				{#if s.everyone}
					<li>
						Bisher hatten <strong>alle</strong> Zugriff. In Teams gibt es das nicht automatisch: Füge
						die Personen hinzu, die den Ort brauchen.
					</li>
				{/if}
				{#if s.withoutAccount > 0}
					<li>
						{s.withoutAccount}
						{s.withoutAccount === 1
							? 'bisher berechtigtes Konto hat'
							: 'bisher berechtigte Konten haben'} kein Konto in Microsoft 365 und {s.withoutAccount ===
						1
							? 'kann'
							: 'können'} nicht übernommen werden. Wenn jemand fehlt, frag die IT.
					</li>
				{/if}
				{#if s.roles.includes('owner') && s.owners === 0}
					<li class="bad">
						Hier fehlt ein Besitzer. Besitzer verwalten später Mitglieder und Einstellungen.
					</li>
				{/if}
				{#if s.deviating.count > 0}
					<li>
						{s.deviating.count}
						{s.deviating.count === 1 ? 'Unterordner hat' : 'Unterordner haben'} bisher eigene Rechte:
						<span class="mono">{s.deviating.paths.join(' · ')}</span>{s.deviating.count >
						s.deviating.paths.length
							? ' und weitere'
							: ''}. Am neuen Ort sehen alle aus dieser Liste auch diese Ordner. Soll das getrennt
						bleiben, wünsch dir in Schritt 1 einen privaten Kanal dafür.
					</li>
				{/if}
			</ul>

			{#if s.people.length > 0}
				<form method="POST" action="?/speichern#{anchor(i)}">
					<input type="hidden" name="space" value={s.key} />
					<div class="scroll">
						<table>
							<thead>
								<tr><th>Person</th><th>Zugriff bisher</th><th>Am neuen Ort</th></tr>
							</thead>
							<tbody>
								{#each s.people as person (person.accountId)}
									<tr class:pending={person.choice === ''}>
										<td>
											<strong>{person.displayName}</strong>
											{#if person.department}
												<div class="muted small">{person.department}</div>
											{/if}
											{#if !person.enabled}
												<div class="flag">Konto ist deaktiviert</div>
											{:else if person.otherDepartment}
												<div class="flag soft">andere Abteilung als die meisten hier</div>
											{/if}
										</td>
										<td class="small">
											{#if person.extra === 'added'}
												von euch hinzugefügt
											{:else if person.extra === 'former'}
												früher berechtigt, heute nicht mehr
											{:else}
												{#each person.origins as o (o)}<div>{o}</div>{/each}
											{/if}
										</td>
										<td>
											<label class="visually-hidden" for="p-{i}-{person.accountId}">
												Zugriff für {person.displayName}
											</label>
											<select
												id="p-{i}-{person.accountId}"
												name="p_{person.accountId}"
												value={person.choice}
											>
												<option value="">
													noch offen (Vorschlag: {ACCESS_CHOICE_LABEL[person.suggested]})
												</option>
												{#each s.roles as role (role)}
													<option value={role}>{ACCESS_ROLE_LABEL[role]}</option>
												{/each}
												<option value="none">Kein Zugriff</option>
											</select>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
					<div class="buttons">
						<button class="btn" type="submit">
							Speichern<span class="visually-hidden">: {s.title}</span>
						</button>
						{#if s.pending > 0}
							<button
								class="btn btn-secondary"
								type="submit"
								formaction="?/vorschlaege#{anchor(i)}"
							>
								Für alle {s.pending} offenen den Vorschlag übernehmen
							</button>
						{/if}
					</div>
				</form>
			{/if}

			<form method="POST" action="?/hinzufuegen#{anchor(i)}" class="add">
				<input type="hidden" name="space" value={s.key} />
				<label>
					Person hinzufügen (Name)
					<input
						type="text"
						name="person"
						maxlength="100"
						required
						value={form?.space === s.key ? (form?.query ?? '') : ''}
						aria-invalid={form?.space === s.key && form?.addError ? 'true' : undefined}
						aria-describedby={form?.space === s.key && form?.addError ? `e-${i}` : undefined}
					/>
				</label>
				<button class="btn btn-secondary" type="submit">Suchen und hinzufügen</button>
			</form>
			{#if form?.space === s.key && form?.addError}
				<p class="err" id="e-{i}" role="alert">{form.addError}</p>
			{/if}
			{#if form?.space === s.key && form?.candidates}
				<form method="POST" action="?/hinzufuegen#{anchor(i)}" class="pick">
					<input type="hidden" name="space" value={s.key} />
					<input type="hidden" name="person" value={form.query} />
					<fieldset>
						<legend>Mehrere Treffer für „{form.query}“ – wen meinst du?</legend>
						{#each form.candidates as c, n (c.id)}
							<label class="radio">
								<input type="radio" name="accountId" value={c.id} required checked={n === 0} />
								<span>
									{c.displayName}
									{#if c.department}<span class="muted small">· {c.department}</span>{/if}
								</span>
							</label>
						{/each}
					</fieldset>
					<button class="btn" type="submit">Als Mitglied hinzufügen</button>
				</form>
			{/if}
		</section>
	{/each}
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
	h3 {
		margin: 0;
		font-size: 16px;
	}
	.lead {
		max-width: 76ch;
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
	.space {
		margin-bottom: 16px;
		scroll-margin-top: 12px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		justify-content: space-between;
		align-items: center;
	}
	.top + p {
		margin: 4px 0 0;
	}
	.tag {
		border: 1px solid var(--ok);
		color: var(--ok);
		border-radius: 999px;
		padding: 3px 10px;
		font-size: 12.5px;
		white-space: nowrap;
	}
	.tag.open {
		border-color: var(--warn);
		color: var(--warn);
	}
	.hints {
		margin: 10px 0;
		padding-left: 18px;
		font-size: 13.5px;
		max-width: 86ch;
	}
	.hints:empty {
		display: none;
	}
	.hints li {
		margin: 4px 0;
	}
	.bad,
	.flag,
	.err {
		color: var(--danger);
	}
	.flag {
		font-size: 12.5px;
	}
	.flag.soft {
		color: var(--warn);
	}
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 12.5px;
		word-break: break-all;
	}
	.scroll {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 14px;
		min-width: 620px;
	}
	th {
		text-align: left;
		padding: 6px 10px;
		font-size: 12px;
		color: var(--text-muted);
	}
	td {
		border-top: 1px solid var(--border);
		padding: 8px 10px;
		vertical-align: top;
	}
	tr.pending td:first-child {
		border-left: 3px solid var(--warn);
	}
	select,
	input[type='text'] {
		min-height: 40px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 0 10px;
		font: inherit;
		font-size: 14px;
		background: var(--surface);
		color: var(--text);
		max-width: 100%;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 12px;
	}
	.add {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		align-items: end;
		margin-top: 16px;
		padding-top: 12px;
		border-top: 1px solid var(--border);
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-muted);
	}
	.err {
		font-size: 13px;
		margin: 6px 0 0;
	}
	.pick {
		margin-top: 10px;
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 12px 14px;
	}
	fieldset {
		border: 0;
		padding: 0;
		margin: 0 0 10px;
	}
	legend {
		font-size: 14px;
		font-weight: 600;
	}
	.radio {
		flex-direction: row;
		align-items: center;
		gap: 8px;
		font-size: 14px;
		color: var(--text);
		min-height: 36px;
	}
	.note {
		border-radius: 8px;
		padding: 10px 14px;
		margin: 10px 0;
	}
	.note.ok {
		background: var(--ok-soft);
		color: var(--ok);
	}
</style>
