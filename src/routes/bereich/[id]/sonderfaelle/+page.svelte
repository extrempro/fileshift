<script lang="ts">
	import PathLabel from '#lib/components/PathLabel.svelte';
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import Chip from '#lib/components/Chip.svelte';
	import Why from '#lib/components/Why.svelte';
	import { resolve } from '$app/paths';
	import { decisionHelp } from '#lib/area-help.ts';
	import {
		SPECIAL_DECISIONS,
		decisionLabel,
		formatBytes,
		formatNumber,
		shareName
	} from '#lib/findings.ts';
	let { data, form } = $props();
	const v = $derived(data.special);
	const exportLink = (rule: string) =>
		resolve('/bereich/[id]/dateien/export', { id: data.area.id }) +
		`?art=${encodeURIComponent(rule)}`;
	const rightLabel = { read: 'Lesen', change: 'Ändern', none: 'Kein Zugriff' };
	const canSuggest = $derived(v.groups.filter((g) => g.decision === '').length);
	const share = $derived(shareName(data.help.shareName));
	const label = (d: Parameters<typeof decisionLabel>[0]) => decisionLabel(d, data.help.shareName);
</script>

<svelte:head><title>{data.area.name} · Sonderfälle · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h2>4. Sonderfälle</h2>
		<p class="lead">
			Manche Dateien passen nicht gut nach Teams, und manches wird vielleicht gar nicht mehr
			gebraucht. Entscheide je Gruppe, was damit geschehen soll. Vergiss nicht, je Gruppe zu
			speichern. Bis zur Freigabe kannst du jede Entscheidung ändern.
		</p>
	</div>
</header>

<Why step={4} />

{#if v.groups.length > 0}
	<details class="card meaning">
		<summary>Was bedeuten die Möglichkeiten?</summary>
		<div class="scroll">
			<table>
				<thead><tr><th>Entscheidung</th><th>Wohin die Dateien kommen</th><th>Wann</th></tr></thead>
				<tbody>
					{#each decisionHelp(data.help.shareName) as d (d.label)}
						<tr><td><strong>{d.label}</strong></td><td>{d.where}</td><td>{d.when}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if data.help.special}
			<p class="special">
				<strong>So erreichst du später „{share}“:</strong>
				{data.help.special}
			</p>
		{/if}
	</details>
{/if}

{#if form?.top && form?.message}<p class="note ok" role="status">{form.message}</p>{/if}

{#if v.groups.length === 0}
	<section class="card">
		<p>
			<strong class="good">Hier ist nichts zu entscheiden.</strong> In deinem Bereich gibt es keine Sonderfälle.
		</p>
	</section>
{:else}
	<div class="progress">
		<p>
			<strong>{v.progress.groups - v.progress.pendingGroups} von {v.progress.groups}</strong>
			Gruppen entschieden{v.progress.done ? '. Dieser Schritt ist fertig.' : '.'}
		</p>
		<progress max={v.progress.groups} value={v.progress.groups - v.progress.pendingGroups}>
			{v.progress.groups - v.progress.pendingGroups} von {v.progress.groups}
		</progress>
		{#if canSuggest > 0}
			<form method="POST" action="?/vorschlaege" use:enhance={stay}>
				<button class="btn btn-secondary" type="submit" disabled={data.locked}>
					Für {canSuggest} offene {canSuggest === 1 ? 'Gruppe' : 'Gruppen'} den Vorschlag übernehmen
				</button>
			</form>
		{/if}
	</div>
{/if}

<fieldset class="lockable" disabled={data.locked}>
	{#each v.groups as g, i (g.key)}
		<section class="card group" id="gruppe-{i + 1}">
			<div class="card-head">
				<h3>{g.text.title}</h3>
				<Chip
					kind={g.decision === '' ? 'wait' : 'done'}
					label={g.decision === '' ? 'offen' : label(g.decision)}
				/>
			</div>
			<p class="muted small">
				{formatNumber(g.count)}
				{g.count === 1 ? 'Datei' : 'Dateien'}{g.bytes ? ` · ${formatBytes(g.bytes)}` : ''}
			</p>
			<p>{g.text.why}</p>
			{#if g.examples.length > 0}
				<p class="small label">Zum Beispiel:</p>
				<ul class="examples">
					{#each g.examples as e (e)}
						<li><PathLabel path={e} kind="file" /></li>
					{/each}
				</ul>
				<p class="small">
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- exportLink() baut mit resolve() -->
					<a href={exportLink(g.rule)} download>Liste herunterladen</a>
				</p>
			{/if}

			{#if form?.key === g.key && form?.message}
				<p class="note ok" role="status">{form.message}</p>
			{/if}

			<form method="POST" action="?/entscheiden#gruppe-{i + 1}" class="stack" use:enhance={stay}>
				<input type="hidden" name="key" value={g.key} />
				<fieldset>
					<legend>Was soll damit geschehen?</legend>
					{#each g.text.options as o (o)}
						<label class="radio">
							<input type="radio" name="decision" value={o} checked={g.decision === o} required />
							<span>
								<strong>{label(o)}</strong>
								{#if g.text.suggested === o}<span class="tag">Vorschlag</span>{/if}
								<span class="muted small block">{SPECIAL_DECISIONS[o].meaning}</span>
							</span>
						</label>
					{/each}
				</fieldset>
				<label class="note-field">
					Hinweis für die IT (freiwillig)
					<textarea
						name="note"
						rows="2"
						maxlength="1000"
						aria-invalid={form?.key === g.key && form?.error ? 'true' : undefined}
						aria-describedby={form?.key === g.key && form?.error ? `e-${i}` : undefined}
						>{form?.key === g.key && form?.error ? form.note : g.note}</textarea
					>
				</label>
				{#if form?.key === g.key && form?.error}
					<p class="err" id="e-{i}" role="alert">{form.error}</p>
				{/if}
				<div>
					<button class="btn" type="submit">
						Speichern<span class="visually-hidden">: {g.text.title}</span>
					</button>
				</div>
			</form>
		</section>
	{/each}

	{#if v.keeps}
		<section class="card" id="rechte">
			<h3>Wer darf an die Dateien in „{share}“?</h3>
			<p>
				Diese Dateien ziehen nicht nach Teams. Sie kommen in einen eigenen Ordner eures Bereichs.
				Lege fest, wer sie dort öffnen oder ändern darf. Verantwortliche und Vertretung haben immer
				Zugriff.
			</p>
			{#if form?.rights && form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
			<form method="POST" action="?/rechte#rechte" class="stack" use:enhance={stay}>
				<div class="scroll">
					<table>
						<thead><tr><th>Person</th><th>Zugriff</th></tr></thead>
						<tbody>
							{#each v.people as p (p.accountId)}
								<tr>
									<td>
										<strong>{p.displayName}</strong>
										{#if p.department}<div class="muted small">{p.department}</div>{/if}
									</td>
									<td>
										{#if p.fixed}
											Ändern <span class="muted small">(verantwortlich oder Vertretung)</span>
										{:else if !p.possible}
											<span class="muted small">
												Nicht möglich: Dieses Konto gibt es nur in Microsoft 365, nicht auf dem
												Laufwerk. Frag bei Bedarf die IT.
											</span>
										{:else}
											<label class="visually-hidden" for="r-{p.accountId}">
												Zugriff für {p.displayName}
											</label>
											<select id="r-{p.accountId}" name="r_{p.accountId}" value={p.right}>
												<option value="">noch offen (Vorschlag: {rightLabel[p.suggested]})</option>
												<option value="read">Lesen</option>
												<option value="change">Ändern</option>
												<option value="none">Kein Zugriff</option>
											</select>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<div class="buttons"><button class="btn" type="submit">Zugriff speichern</button></div>
			</form>
			{#if v.progress.pendingRights > 0}
				<p class="muted small">
					Noch offen: {v.progress.pendingRights}
					{v.progress.pendingRights === 1 ? 'Person' : 'Personen'}.
				</p>
			{/if}
		</section>
	{/if}
</fieldset>

<style>
	.examples {
		list-style: none;
		margin: 0 0 8px;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.label {
		margin: 0 0 4px;
		font-weight: 600;
	}
	.meaning {
		padding: 4px 20px;
	}
	.special {
		white-space: pre-line;
		margin: 12px 0;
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
	section > p {
		max-width: 84ch;
	}
</style>
