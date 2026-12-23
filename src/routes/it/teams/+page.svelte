<script lang="ts">
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import PageGuide from '#lib/components/PageGuide.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import { teamActionChip } from '#lib/chips.ts';
	import { resolve } from '$app/paths';
	import { NAME_PLACEHOLDER } from '#lib/naming.ts';
	import { MAX_SKIP_REASON } from '#lib/move.ts';
	let { data, form } = $props();
	const checkLink = $derived(resolve('/it/teams') + '?pruefen=1');
	const actionLabel = {
		create: 'würde angelegt',
		exists: 'existiert schon',
		check: 'noch nicht geprüft',
		blocked: 'gesperrt',
		provisioning: 'wird angelegt',
		ready: 'angelegt'
	};
	const channelType = { standard: 'Standard', private: 'privat', shared: 'geteilt' };
	const count = (a: string) => data.plan.teams.filter((t) => t.action === a).length;
</script>

<svelte:head><title>Teams · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Teams</h1>
		<p class="lead">
			Diese Teams, Kanäle und Archive entstehen aus dem Mapping. Angelegt wird je Team auf
			Knopfdruck, zunächst nur mit Besitzern; alle anderen kommen am Stichtag dazu.
		</p>
	</div>
</header>

<PageGuide page="teams" href={resolve('/it')} />

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}

<section class="card">
	<h2>Namensmuster</h2>
	<p class="muted small">
		Neue Teams sollen so heißen. <code>{NAME_PLACEHOLDER}</code> steht für den Namen aus dem Ordner,
		zum Beispiel <code>ABT-{NAME_PLACEHOLDER}</code>. Vorschläge nutzen das Muster; hier wird jeder
		Teamname dagegen geprüft.
	</p>
	{#if data.isAdmin}
		<form method="POST" action="?/muster" class="inline" use:enhance={stay}>
			<label>
				Muster
				<input
					type="text"
					name="pattern"
					maxlength="80"
					required
					value={form?.pattern ?? data.plan.pattern}
					aria-invalid={form?.patternError ? 'true' : undefined}
					aria-describedby={form?.patternError ? 'e-pattern' : undefined}
				/>
			</label>
			<button class="btn btn-secondary" type="submit">Speichern</button>
		</form>
		{#if form?.patternError}<p class="err" id="e-pattern" role="alert">{form.patternError}</p>{/if}
	{:else}
		<p><code>{data.plan.pattern}</code></p>
	{/if}
</section>

<div class="summary">
	<p>
		<strong>{data.plan.teams.length}</strong>
		{data.plan.teams.length === 1 ? 'Team oder Archiv' : 'Teams und Archive'} im Plan
		{#if data.plan.checked}
			· {count('create')} würden angelegt · {count('exists')} existieren schon · {count('blocked')} gesperrt
		{:else}
			· {count('blocked')} gesperrt · Bestand in Microsoft 365 noch nicht geprüft
		{/if}
	</p>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
	<a class="btn btn-secondary" href={checkLink}>Gegen Microsoft 365 prüfen</a>
</div>
{#if data.plan.checkError}
	<p class="note bad" role="alert">
		Die Prüfung gegen Microsoft 365 ist fehlgeschlagen: {data.plan.checkError}. Der Plan unten ist
		ungeprüft.
	</p>
{/if}

{#each data.plan.teams as t (t.kind + ':' + t.name)}
	<section class="card team">
		<div class="card-head">
			<div>
				<h2>{t.name}</h2>
				<p class="muted small">
					{t.kind === 'team' ? 'Team' : 'Archiv (Gruppe ohne Team)'} · aus: {t.areas.join(', ')}
				</p>
			</div>
			<Chip
				kind={teamActionChip(t.action)}
				label={t.adopted && t.action === 'ready' ? 'übernommen' : actionLabel[t.action]}
			/>
		</div>
		{#if t.adopted}
			<p class="small">
				Besitzer und Mitglieder: wie im vorhandenen Team, fileshift ändert sie nicht.
			</p>
		{:else}
			<p class="small">
				Besitzer: {t.owners.join(', ') || 'niemand'} · {t.later}
				{t.later === 1 ? 'weitere Person wird' : 'weitere Personen werden'} erst am Stichtag freigeschaltet
			</p>
		{/if}
		{#if t.channels.length > 0}
			<p class="small">
				Kanäle:
				{#each t.channels as c, i (c.name)}
					{i > 0 ? ' · ' : ''}{c.name}
					<span class="muted">
						({channelType[c.type]}{c.type === 'standard'
							? ''
							: `, ${c.owners} Besitzer, ${c.later} später`})
					</span>
				{/each}
			</p>
		{/if}
		{#if t.problems.length > 0}
			<ul class="problems">
				{#each t.problems as p (p)}<li>{p}</li>{/each}
			</ul>
		{/if}
		{#if t.notes.length > 0}
			<ul class="notes">
				{#each t.notes as n (n)}<li>{n}</li>{/each}
			</ul>
		{/if}

		{#if form?.team === t.name}
			{#if form?.teamError}<p class="note bad" role="alert">{form.teamError}</p>{/if}
			{#if form?.teamSteps?.length}
				<ul class="done" role="status">
					{#each form.teamSteps as step (step)}<li>{step}</li>{/each}
				</ul>
			{/if}
		{/if}

		{#if t.provisioned}
			{#if t.provisioned.error}
				<p class="note bad">Letzter Fehler: {t.provisioned.error}</p>
			{/if}
			{#if t.provisioned.channels.length > 0}
				<div class="scroll">
					<table>
						<thead>
							<tr>
								<th>{t.kind === 'team' ? 'Kanal' : 'Bibliothek'}</th>
								<th>Adresse des Dateiordners</th>
							</tr>
						</thead>
						<tbody>
							{#each t.provisioned.channels as c (c.id)}
								<tr>
									<td>
										{c.name}
										{#if t.kind === 'team'}
											<span class="muted small">
												({c.isPrimary
													? 'erster Kanal'
													: channelType[c.type as keyof typeof channelType]}{c.pending
													? ', wird noch eingerichtet'
													: ''})
											</span>
										{/if}
									</td>
									<td>
										{#if data.isAdmin}
											<form method="POST" action="?/adresse" class="url" use:enhance={stay}>
												<input type="hidden" name="channel" value={c.id} />
												<input type="hidden" name="team" value={t.name} />
												<label class="visually-hidden" for="u-{c.id}">
													Adresse des Ordners von {c.name}
												</label>
												<input
													id="u-{c.id}"
													type="url"
													name="url"
													maxlength="800"
													placeholder="https://…sharepoint.com/sites/…"
													value={c.folderUrl ?? ''}
												/>
												<button class="btn btn-secondary" type="submit">Speichern</button>
											</form>
										{:else}
											<span class="mono">{c.folderUrl ?? 'fehlt noch'}</span>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		{/if}

		{#if t.provisioned && t.activation.total > 0}
			<div class="activation">
				<div>
					<strong>Mitglieder am Stichtag:</strong>
					{t.activation.done} von {t.activation.total} freigeschaltet
					{#if !t.activation.atCutover}
						<span class="muted small">
							· möglich, sobald der Stand des Bereichs auf „Tag des Umzugs“ steht
						</span>
					{/if}
				</div>
				{#if t.activation.waiting}
					<p class="note warn small">{t.activation.waiting}</p>
				{/if}
				{#if data.isAdmin && t.activation.allowed && t.activation.done < t.activation.total}
					<form method="POST" action="?/freischalten" class="go" use:enhance={stay}>
						<input type="hidden" name="name" value={t.name} />
						<input type="hidden" name="art" value={t.kind} />
						{#if t.activation.waiting}
							<label class="check">
								<input type="checkbox" name="ueberspringen" value="1" />
								Trotzdem jetzt freischalten (steht mit Grund im Verlauf)
							</label>
							<label class="reason">
								Grund
								<input
									type="text"
									name="grund"
									maxlength={MAX_SKIP_REASON}
									value={form?.team === t.name && form && 'reason' in form
										? (form.reason ?? '')
										: ''}
									aria-invalid={form?.team === t.name && form && 'reasonError' in form
										? 'true'
										: undefined}
								/>
							</label>
						{/if}
						<label class="check">
							<input type="checkbox" name="sicher" value="1" />
							Ja, die Mitglieder von „{t.name}“ jetzt freischalten
						</label>
						<button class="btn" type="submit">Mitglieder freischalten</button>
					</form>
				{/if}
			</div>
		{/if}

		{#if data.isAdmin}
			{@const what = t.kind === 'team' ? 'Team' : 'Archiv'}
			{#if t.action === 'create'}
				<form method="POST" action="?/anlegen" class="go" use:enhance={stay}>
					<input type="hidden" name="name" value={t.name} />
					<input type="hidden" name="art" value={t.kind} />
					<input type="hidden" name="neu" value="1" />
					<label class="check">
						<input type="checkbox" name="sicher" value="1" />
						Ja, das {what} „{t.name}“ jetzt in Microsoft 365 anlegen
					</label>
					<button class="btn" type="submit">{what} anlegen</button>
				</form>
			{:else if t.action === 'provisioning' || t.action === 'ready'}
				<form method="POST" action="?/anlegen" class="go" use:enhance={stay}>
					<input type="hidden" name="name" value={t.name} />
					<input type="hidden" name="art" value={t.kind} />
					<button class="btn btn-secondary" type="submit">
						{t.action === 'ready' ? 'Erneut abgleichen' : 'Fortsetzen'}<span
							class="visually-hidden"
						>
							: {t.name}
						</span>
					</button>
					<span class="muted small">
						{t.adopted
							? 'Übernommen: zieht neue Zeilen und fehlende Adressen nach, legt nichts an.'
							: t.kind === 'team'
								? 'Legt nichts doppelt an: ergänzt fehlende Besitzer, Kanäle und Adressen.'
								: 'Legt nichts doppelt an: liest die Adresse der Bibliothek, sobald die Site eingerichtet ist.'}
					</span>
				</form>
			{:else if t.action === 'check'}
				<p class="muted small">
					Prüfe zuerst gegen Microsoft 365; danach lässt sich das {what} anlegen.
				</p>
			{:else if t.adoption}
				<div class="adopt">
					<p>
						<strong>Vorhandenes Team übernehmen:</strong> fileshift merkt sich das Team und stellt die
						Zeilen bereit, legt aber nichts an und ändert dort nichts.
					</p>
					<ul class="notes">
						<li>
							Wer heute Mitglied ist, sieht die Daten ab der ersten Kopie, nicht erst am Tag des
							Umzugs.
						</li>
						<li>
							Besitzer und Mitglieder fasst fileshift nicht an; „Wer darf rein“ aus Schritt 3 wirkt
							hier nicht.
						</li>
						<li>Am Ziel entfernt fileshift später nur etwas innerhalb der Zielordner.</li>
					</ul>
					{#if t.adoption.problems.length > 0}
						<ul class="problems">
							{#each t.adoption.problems as p (p)}<li>{p}</li>{/each}
						</ul>
					{:else}
						<form method="POST" action="?/uebernehmen" class="go" use:enhance={stay}>
							<input type="hidden" name="name" value={t.name} />
							<label class="check">
								<input type="checkbox" name="sicher" value="1" />
								Ja, „{t.name}“ ist das richtige Team, und die Zielordner gibt es dort noch nicht
							</label>
							<button class="btn" type="submit">Team übernehmen</button>
						</form>
					{/if}
				</div>
			{/if}
			{#if t.adopted}
				<form method="POST" action="?/uebernahmeZurueck" class="go" use:enhance={stay}>
					<input type="hidden" name="name" value={t.name} />
					<label class="check">
						<input type="checkbox" name="sicher" value="1" />
						Übernahme von „{t.name}“ zurücknehmen
					</label>
					<button class="btn btn-secondary" type="submit">Zurücknehmen</button>
					<span class="muted small">
						Geht, solange der Umzug der Bereiche nicht begonnen hat. In Microsoft 365 ändert sich
						nichts.
					</span>
				</form>
			{/if}
		{/if}
	</section>
{:else}
	<section class="card">
		<p class="muted">
			Noch nichts im Plan. Ordne im <a href={resolve('/it/mapping')}>Mapping</a> Ordner Teams und Bereichen
			zu.
		</p>
	</section>
{/each}

<style>
	.go {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 14px;
		align-items: center;
		margin-top: 12px;
	}
	.go .reason {
		display: flex;
		flex-direction: column;
		gap: 4px;
		width: min(100%, 520px);
	}
	.go .reason input {
		width: 100%;
	}
	.adopt {
		border-top: 1px solid var(--border);
		padding-top: 10px;
		margin-top: 10px;
	}
	.adopt p {
		margin: 0 0 6px;
	}
	.activation {
		border-top: 1px solid var(--border);
		margin-top: 14px;
		padding-top: 14px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.url {
		display: flex;
		gap: 8px;
	}
	code {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 12.5px;
	}
</style>
