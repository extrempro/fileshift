<script lang="ts">
	import LateReason from '#lib/components/LateReason.svelte';
	import AreaTabs from '#lib/components/AreaTabs.svelte';
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import PersonSearch from '#lib/components/PersonSearch.svelte';
	import { resolve } from '$app/paths';
	import { describeTarget } from '#lib/mapping.ts';
	import Chip from '#lib/components/Chip.svelte';
	import AreaBar from '#lib/components/AreaBar.svelte';
	import { movePhaseChip } from '#lib/chips.ts';
	import { formatBytes } from '#lib/findings.ts';
	import {
		MAX_SKIP_REASON,
		MOVE_PHASES,
		MOVE_PHASE_LABEL,
		MOVE_PHASE_MEANING,
		dayValue,
		dueText,
		formatDay
	} from '#lib/move.ts';
	let { data, form } = $props();
	const a = $derived(data.area);
	const roleLabel = { owner: 'verantwortlich', deputy: 'Vertretung' };
	const m = $derived(data.move);
	const due = $derived(dueText(m));
</script>

<svelte:head><title>{a.name} · Bereich · fileshift</title></svelte:head>

<p class="back"><a href={resolve('/it')}>← Übersicht</a></p>
<div class="title">
	<h1>{a.name}</h1>
	<Chip kind={data.status.chip} label={data.status.word} />
</div>
<p class="muted sub">
	{a.shared
		? 'Gemeinsamer Bereich: mehrere Verantwortliche, alle müssen freigeben.'
		: 'Eine verantwortliche Person gibt frei.'}
</p>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}

<AreaBar bar={data.bar} id={a.id} />
<AreaTabs id={a.id} current="bereich" />

<section class="card" id="umzug">
	<div class="card-head">
		<h2>Frist und Umzug</h2>
		<Chip kind={movePhaseChip(m.phase)} label={MOVE_PHASE_LABEL[m.phase]} />
	</div>
	{#if form?.moveMessage}<p class="note ok" role="status">{form.moveMessage}</p>{/if}
	{#if form?.moveError}<p class="note bad" role="alert">{form.moveError}</p>{/if}

	<h3>Frist für die Freigabe</h3>
	<p class="due {due.kind}">{due.text}</p>
	{#if m.dueNote}<p class="muted small">Grund der Verlängerung: {m.dueNote}</p>{/if}
	<p class="muted small">
		Bis zu diesem Tag sollen die Verantwortlichen ihre fünf Schritte erledigt und freigegeben haben.
		Sie sehen die Frist oben in ihrer Bereichsansicht.
	</p>
	{#if data.isAdmin}
		<form method="POST" action="?/frist" class="inline" use:enhance={stay}>
			<label>
				{m.dueDate ? 'Neue Frist' : 'Frist'}
				<input
					type="date"
					name="due"
					value={form?.dueValues?.due ?? dayValue(m.dueDate)}
					aria-invalid={form?.dueErrors?.due ? 'true' : undefined}
				/>
			</label>
			{#if m.dueDate}
				<label class="grow">
					Grund (nötig, wenn du verlängerst)
					<input
						type="text"
						name="note"
						maxlength="300"
						value={form?.dueValues?.note ?? ''}
						aria-invalid={form?.dueErrors?.note ? 'true' : undefined}
					/>
				</label>
			{/if}
			<button class="btn btn-secondary" type="submit">
				{m.dueDate ? 'Frist ändern' : 'Frist setzen'}
			</button>
		</form>
		{#if form?.dueErrors}
			<p class="err" role="alert">{Object.values(form.dueErrors).join(' ')}</p>
		{/if}
		{#if m.dueDate}
			<p class="muted small">Leeres Datum entfernt die Frist.</p>
		{/if}
	{/if}

	<h3>Tag des Umzugs</h3>
	<p><strong>{formatDay(m.cutoverDate)}</strong></p>
	{#if data.isAdmin}
		<form method="POST" action="?/termin" class="inline" use:enhance={stay}>
			<label>
				Tag des Umzugs
				<input
					type="date"
					name="cutover"
					value={form?.cutoverValue ?? dayValue(m.cutoverDate)}
					aria-invalid={form?.cutoverError ? 'true' : undefined}
				/>
			</label>
			<button class="btn btn-secondary" type="submit">Speichern</button>
		</form>
		{#if form?.cutoverError}<p class="err" role="alert">{form.cutoverError}</p>{/if}
	{/if}

	<h3>Stand des Umzugs</h3>
	<p class="muted small">{MOVE_PHASE_MEANING[m.phase]}</p>
	<p class="small">
		Den Stand schaltest du mit den Aufgaben im Reiter
		<a href={resolve('/it/zustaendigkeiten/[id]/umzug', { id: a.id })}>Umzug</a> weiter.
	</p>
	{#if data.isAdmin}
		<details class="manual" open={!!form?.phaseValue}>
			<summary>Stand von Hand ändern (nur für Korrekturen)</summary>
			<form method="POST" action="?/phase" class="inline" use:enhance={stay}>
				<label>
					Stand
					<select name="phase" value={form?.phaseValue ?? m.phase}>
						{#each MOVE_PHASES as p (p)}<option value={p}>{MOVE_PHASE_LABEL[p]}</option>{/each}
					</select>
				</label>
				<button class="btn btn-secondary" type="submit">Stand setzen</button>
				<span class="muted small">
					Ab „Ruhephase“ kann der Bereich seine Freigabe nicht mehr zurücknehmen.
				</span>
				{#if form?.moveError && form?.phaseValue && !form?.phaseBlockers}
					<p class="err phase-err" role="alert">{form.moveError}</p>
				{/if}
				{#if form?.phaseBlockers}
					<div class="jump">
						<div role="alert">
							<p><strong>Für „{MOVE_PHASE_LABEL[form.phaseValue]}“ fehlt noch:</strong></p>
							<ul>
								{#each form.phaseBlockers as b (b)}<li>{b}</li>{/each}
							</ul>
						</div>
						<p class="muted small">
							Du kannst den Stand trotzdem setzen, zum Beispiel wenn der Bereich außerhalb von
							fileshift umgezogen ist. Das steht mit deinem Grund im Verlauf.
						</p>
						<label class="check">
							<input type="checkbox" name="ueberspringen" value="1" />
							Trotzdem auf „{MOVE_PHASE_LABEL[form.phaseValue]}“ setzen
						</label>
						<label class="reason">
							Grund
							<input
								type="text"
								name="grund"
								maxlength={MAX_SKIP_REASON}
								value={form.phaseReason ?? ''}
								aria-invalid={form.phaseReasonError ? 'true' : undefined}
							/>
						</label>
						{#if form.phaseReasonError}<p class="err" role="alert">{form.phaseReasonError}</p>{/if}
						<button class="btn" type="submit">Trotzdem setzen</button>
					</div>
				{/if}
			</form>
			<p class="muted small">
				Die Stände folgen aufeinander: Ruhephase erst nach Freigabe und angelegten Teams, Tag des
				Umzugs erst mit geprüftem Schreibschutz, abgeschlossen erst nach dem Tag des Umzugs. Zurück
				geht, solange die alten Ordner nicht gelöscht sind.
			</p>
		</details>
	{/if}

	<h3>Umziehen</h3>
	<p class="muted small">
		Geschätzter Bedarf in SharePoint: {formatBytes(Number(m.forecastBytes))}
		{#if m.storage.light === 'tight' || m.storage.light === 'short'}
			· <strong class="bad">Der Platz reicht nicht</strong>, bis zur Reserve fehlen
			{formatBytes(m.storage.missingBytes)}
		{/if}
	</p>
	<div class="inline">
		<a class="btn btn-secondary" href={resolve('/it/zustaendigkeiten/[id]/export', { id: a.id })}>
			Liste für Migration Manager
		</a>
		<a class="btn btn-secondary" href={resolve('/it/zustaendigkeiten/[id]/berichte', { id: a.id })}>
			Berichte und Abgleich
		</a>
		<a
			class="btn btn-secondary"
			href={resolve('/it/zustaendigkeiten/[id]/schreibschutz', { id: a.id })}
		>
			Schreibschutz der alten Ordner
		</a>
		<a class="btn btn-secondary" href={resolve('/it/zustaendigkeiten/[id]/ablage', { id: a.id })}>
			Neue Ablage – Schritt für Schritt
		</a>
	</div>
</section>

<section class="card" id="personen">
	<h2>Personen</h2>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th>Person</th><th>Rolle</th><th><span class="visually-hidden">Aktion</span></th>
				</tr>
			</thead>
			<tbody>
				{#each a.people as p (p.accountId)}
					<tr>
						<td>
							<strong>{p.displayName}</strong>
							<div class="muted small">{p.userPrincipalName}</div>
							{#if !p.enabled}<div class="flag">Konto deaktiviert</div>{/if}
						</td>
						<td>{roleLabel[p.role]}</td>
						<td class="right">
							{#if data.isAdmin}
								<form method="POST" action="?/entfernen" use:enhance={stay}>
									<input type="hidden" name="accountId" value={p.accountId} />
									<button class="btn btn-secondary" type="submit">
										Entfernen<span class="visually-hidden">: {p.displayName}</span>
									</button>
								</form>
							{/if}
						</td>
					</tr>
				{:else}
					<tr><td colspan="3" class="muted">Noch niemand zugewiesen.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>

	{#if data.isAdmin}
		<h3>Person zuweisen</h3>
		<form method="POST" action="?/zuweisen" class="inline" use:enhance={stay} data-clear>
			<div class="grow">
				<PersonSearch
					id="person"
					label="Name oder E-Mail"
					value={form?.query ?? ''}
					invalid={!!form?.assignError}
					describedby={form?.assignError ? 'e-person' : undefined}
				/>
			</div>
			<label>
				Rolle
				<select name="role" value={form?.role ?? 'owner'}>
					<option value="owner">verantwortlich</option>
					<option value="deputy">Vertretung</option>
				</select>
			</label>
			<button class="btn" type="submit">Zuweisen</button>
		</form>
		{#if form?.assignError}<p class="err" id="e-person" role="alert">{form.assignError}</p>{/if}
		{#if !a.shared}
			<p class="muted small">
				Eine neue verantwortliche Person löst die bisherige ab. Was im Bereich schon entschieden
				wurde, bleibt erhalten.
			</p>
		{/if}

		{#if form?.lateRole}
			{@const l = form.lateRole}
			<form method="POST" action="?/{l.action}" class="pick" use:enhance={stay}>
				<input type="hidden" name="accountId" value={l.accountId} />
				<input type="hidden" name="role" value={l.role} />
				<LateReason
					areas={l.areas}
					reason={l.reason}
					error={l.error}
					label={l.action === 'entfernen'
						? 'Trotzdem die verantwortliche Person entfernen'
						: `Trotzdem ${l.name ? `${l.name} ` : ''}als ${l.role === 'deputy' ? 'Vertretung' : 'verantwortlich'} zuweisen`}
				/>
				<button class="btn" type="submit">
					{l.action === 'entfernen' ? 'Entfernen' : 'Zuweisen'}
				</button>
			</form>
		{/if}

		{#if form?.candidates}
			<form method="POST" action="?/zuweisen" class="pick" use:enhance={stay}>
				<fieldset>
					<legend>Mehrere Treffer für „{form.query}“ – wen meinst du?</legend>
					{#each form.candidates as c, i (c.id)}
						<label class="radio">
							<input type="radio" name="accountId" value={c.id} required checked={i === 0} />
							<span>
								{c.displayName}
								<span class="muted small">
									· {c.userPrincipalName}{c.department ? ` · ${c.department}` : ''}
								</span>
							</span>
						</label>
					{/each}
				</fieldset>
				<input type="hidden" name="role" value={form.role} />
				<input type="hidden" name="person" value={form.query} />
				<button class="btn" type="submit">
					Als {form.role === 'deputy' ? 'Vertretung' : 'verantwortlich'} zuweisen
				</button>
				{#if form.candidates.length >= 8}
					<p class="muted small">Es werden höchstens 8 Treffer gezeigt. Grenze die Suche ein.</p>
				{/if}
			</form>
		{/if}
	{/if}
</section>

<section class="card">
	<h2>Ordner in diesem Bereich</h2>
	{#if data.mappings.length === 0}
		<p class="muted">
			Noch kein Ordner. Ordne unter
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- mit resolve() gebaut -->
			<a href="{resolve('/it/einrichten')}?bereich={a.id}">Bereiche einrichten</a> Ordner diesem Bereich
			zu.
		</p>
	{:else}
		<ul class="folders">
			{#each data.mappings as m (m.id)}
				<li>
					<a href={resolve('/it/mapping/[id]', { id: m.id })}>{m.sourcePath}</a>
					<span class="muted">· {m.sourceName} → {describeTarget(m.target)}</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>

{#if data.isAdmin}
	<section class="card">
		<h2>Bereich bearbeiten</h2>
		<form method="POST" action="?/speichern" class="inline" use:enhance={stay}>
			<label class="grow">
				Name
				<input type="text" name="name" maxlength="80" required value={a.name} />
			</label>
			<label class="check">
				<input type="checkbox" name="shared" value="1" checked={a.shared} />
				Gemeinsamer Bereich
			</label>
			<button class="btn btn-secondary" type="submit">Speichern</button>
		</form>
		{#if form?.saveError}<p class="err" role="alert">{form.saveError}</p>{/if}
	</section>

	<section class="card">
		<h2>Bereich löschen</h2>
		<p class="muted small">
			Die Zuweisungen der Personen entfallen. Die Ordner bleiben im Mapping und stehen danach ohne
			Bereich da.
		</p>
		<form method="POST" action="?/loeschen" class="inline" use:enhance={stay}>
			<label class="check">
				<input type="checkbox" name="sicher" value="1" />
				Ja, diesen Bereich löschen
			</label>
			<button class="btn btn-secondary" type="submit">Löschen</button>
		</form>
		{#if form?.deleteError}<p class="err" role="alert">{form.deleteError}</p>{/if}
	</section>
{/if}

<style>
	.due {
		font-weight: 600;
		margin: 0 0 4px;
	}
	.due.overdue,
	.bad {
		color: var(--danger);
	}
	.due.soon {
		color: var(--warn);
	}
	.title {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px;
	}
	.title h1 {
		margin: 0;
	}
	#umzug h3 {
		margin: 18px 0 6px;
	}
	.manual {
		margin-top: 8px;
	}
	.manual summary {
		cursor: pointer;
		font-weight: 600;
		min-height: 28px;
	}
	.manual[open] summary {
		margin-bottom: 10px;
	}
	.jump {
		flex-basis: 100%;
		display: grid;
		gap: 8px;
		justify-items: start;
		margin-top: 8px;
		padding: 12px 14px;
		border: 1px solid var(--warn);
		border-radius: 8px;
	}
	.jump p,
	.jump ul {
		margin: 0;
	}
	.jump .reason {
		width: min(100%, 520px);
	}
	.jump .reason input {
		width: 100%;
	}
	.phase-err {
		flex-basis: 100%;
		margin: 4px 0 0;
	}
</style>
