<script lang="ts">
	import { resolve } from '$app/paths';
	import { NAME_PLACEHOLDER } from '#lib/naming.ts';
	let { data, form } = $props();
	const link = (waveId: string | null, check: boolean) => {
		const q = [waveId ? `welle=${waveId}` : '', check ? 'pruefen=1' : ''].filter(Boolean).join('&');
		return resolve('/it/teams') + (q ? `?${q}` : '');
	};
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

<div class="head">
	<p class="muted small">
		Diese Teams, Kanäle und Archive entstehen aus dem Mapping. Angelegt wird je Team auf Knopfdruck,
		zunächst nur mit Besitzern; alle anderen kommen am Stichtag dazu.
	</p>
	<h1>Teams</h1>
</div>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}

<section class="card">
	<h2>Namensmuster</h2>
	<p class="muted small">
		Neue Teams sollen so heißen. <code>{NAME_PLACEHOLDER}</code> steht für den Namen aus dem Ordner,
		zum Beispiel <code>ABT-{NAME_PLACEHOLDER}</code>. Vorschläge nutzen das Muster; hier wird jeder
		Teamname dagegen geprüft.
	</p>
	{#if data.isAdmin}
		<form method="POST" action="?/muster" class="inline">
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

<nav class="filter" aria-label="Welle">
	<!-- eslint-disable svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
	<a href={link(null, false)} aria-current={data.waveId === null ? 'page' : undefined}>Alle</a>
	{#each data.waves as w (w.id)}
		<a href={link(w.id, false)} aria-current={data.waveId === w.id ? 'page' : undefined}>
			{w.name}
		</a>
	{/each}
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
</nav>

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
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
	<a class="btn btn-secondary" href={link(data.waveId, true)}>Gegen Microsoft 365 prüfen</a>
</div>
{#if data.plan.checkError}
	<p class="note bad" role="alert">
		Die Prüfung gegen Microsoft 365 ist fehlgeschlagen: {data.plan.checkError}. Der Plan unten ist
		ungeprüft.
	</p>
{/if}

{#each data.plan.teams as t (t.kind + ':' + t.name)}
	<section class="card team">
		<div class="top">
			<div>
				<h2>{t.name}</h2>
				<p class="muted small">
					{t.kind === 'team' ? 'Team' : 'Archiv (Gruppe ohne Team)'} · aus: {t.areas.join(', ')}
				</p>
			</div>
			<span class="tag {t.action}">{actionLabel[t.action]}</span>
		</div>
		<p class="small">
			Besitzer: {t.owners.join(', ') || 'niemand'} · {t.later}
			{t.later === 1 ? 'weitere Person wird' : 'weitere Personen werden'} erst am Stichtag freigeschaltet
		</p>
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
						<thead><tr><th>Kanal</th><th>Adresse des Dateiordners</th></tr></thead>
						<tbody>
							{#each t.provisioned.channels as c (c.id)}
								<tr>
									<td>
										{c.name}
										<span class="muted small">
											({c.isPrimary
												? 'erster Kanal'
												: channelType[c.type as keyof typeof channelType]}{c.pending
												? ', wird noch eingerichtet'
												: ''})
										</span>
									</td>
									<td>
										{#if data.isAdmin}
											<form method="POST" action="?/adresse" class="url">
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

		{#if data.isAdmin && t.kind === 'team'}
			{#if t.action === 'create'}
				<form method="POST" action="?/anlegen" class="go">
					<input type="hidden" name="name" value={t.name} />
					<input type="hidden" name="neu" value="1" />
					<label class="check">
						<input type="checkbox" name="sicher" value="1" />
						Ja, das Team „{t.name}“ jetzt in Microsoft 365 anlegen
					</label>
					<button class="btn" type="submit">Team anlegen</button>
				</form>
			{:else if t.action === 'provisioning' || t.action === 'ready'}
				<form method="POST" action="?/anlegen" class="go">
					<input type="hidden" name="name" value={t.name} />
					<button class="btn btn-secondary" type="submit">
						{t.action === 'ready' ? 'Erneut abgleichen' : 'Fortsetzen'}<span
							class="visually-hidden"
						>
							: {t.name}
						</span>
					</button>
					<span class="muted small">
						Legt nichts doppelt an: ergänzt fehlende Besitzer, Kanäle und Adressen.
					</span>
				</form>
			{:else if t.action === 'check'}
				<p class="muted small">
					Prüfe zuerst gegen Microsoft 365; danach lässt sich das Team anlegen.
				</p>
			{/if}
		{:else if data.isAdmin && t.kind === 'archive'}
			<p class="muted small">Archive legt fileshift noch nicht an. Das folgt.</p>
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
	.done {
		margin: 10px 0;
		padding: 10px 14px 10px 30px;
		border-radius: 8px;
		background: var(--ok-soft);
		color: var(--ok);
		font-size: 13.5px;
	}
	.scroll {
		overflow-x: auto;
		margin-top: 10px;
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
		vertical-align: middle;
	}
	.url {
		display: flex;
		gap: 8px;
	}
	.url input {
		flex: 1;
		min-width: 240px;
		min-height: 40px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 0 10px;
		font: inherit;
		font-size: 13px;
		background: var(--surface);
		color: var(--text);
	}
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 12.5px;
		word-break: break-all;
	}
	.go {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 16px;
		align-items: center;
		margin-top: 12px;
	}
	.check {
		flex-direction: row;
		align-items: center;
		gap: 8px;
		font-size: 14px;
		color: var(--text);
		min-height: 40px;
	}
	.head {
		margin-bottom: 20px;
	}
	.head p {
		margin: 0 0 4px;
	}
	.small {
		font-size: 13px;
	}
	section {
		margin-bottom: 16px;
	}
	h2 {
		margin: 0;
	}
	code {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 12.5px;
	}
	.inline {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: end;
		margin-top: 8px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-muted);
	}
	input[type='text'] {
		min-height: 40px;
		min-width: 260px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 0 10px;
		font: inherit;
		font-size: 14px;
		background: var(--surface);
		color: var(--text);
	}
	.filter {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-bottom: 12px;
	}
	.filter a {
		padding: 8px 14px;
		border-radius: 8px;
		border: 1px solid var(--border);
		text-decoration: none;
		color: var(--text);
		font-size: 14px;
	}
	.filter a[aria-current='page'] {
		border-color: var(--border-strong);
		font-weight: 600;
		background: var(--surface);
	}
	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 20px;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 14px;
	}
	.summary p {
		margin: 0;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		justify-content: space-between;
		align-items: start;
	}
	.top p {
		margin: 2px 0 0;
	}
	.tag {
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		padding: 3px 10px;
		font-size: 12.5px;
		white-space: nowrap;
	}
	.tag.create,
	.tag.ready,
	.tag.exists {
		border-color: var(--ok);
		color: var(--ok);
	}
	.tag.blocked {
		border-color: var(--danger);
		color: var(--danger);
	}
	.problems,
	.notes {
		margin: 8px 0 0;
		padding-left: 18px;
		font-size: 13.5px;
	}
	.problems {
		color: var(--danger);
	}
	.notes {
		color: var(--text-muted);
	}
	.err {
		color: var(--danger);
		font-size: 13px;
		margin: 6px 0 0;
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
