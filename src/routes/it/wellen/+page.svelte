<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatBytes } from '#lib/findings.ts';
	import {
		VERSION_SURCHARGE,
		WAVE_PHASES,
		WAVE_PHASE_LABEL,
		WAVE_PHASE_MEANING,
		dayValue,
		formatDay
	} from '#lib/waves.ts';
	let { data, form } = $props();
	const areaLink = (id: string) => resolve('/it/zustaendigkeiten/[id]', { id });
	const stepsDone = (a: { steps: { ok: boolean }[] }) => a.steps.filter((s) => s.ok).length;
</script>

<svelte:head><title>Wellen · fileshift</title></svelte:head>

<div class="head">
	<p class="muted small">
		Eine Welle fasst Bereiche zusammen, die am selben Tag umziehen. Die Bereiche sehen Stichtag und
		Frist in ihrer Ansicht.
	</p>
	<h1>Wellen</h1>
</div>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}

{#each data.waves as w (w.id)}
	<section class="card wave">
		<div class="top">
			<div>
				<h2>{w.name}</h2>
				<p class="muted small">
					Stichtag: <strong>{formatDay(w.cutoverDate)}</strong> · Freigabe bis:
					<strong>{formatDay(w.dueDate)}</strong>
				</p>
			</div>
			<span class="tag">{WAVE_PHASE_LABEL[w.phase]}</span>
		</div>
		<p class="small">{WAVE_PHASE_MEANING[w.phase]}</p>
		<p class="small">
			{w.areas.length}
			{w.areas.length === 1 ? 'Bereich' : 'Bereiche'}, davon {w.released} freigegeben ·
			<span class:bad={w.blockers > 0}>{w.blockers} offene Blocker</span> · geschätzter
			Speicherbedarf:
			<strong>{formatBytes(w.forecastBytes)}</strong>
			<span class="muted">
				(mit {Math.round(VERSION_SURCHARGE * 100)} % Aufschlag für Versionen)
			</span>
		</p>

		<div class="scroll">
			<table>
				<thead>
					<tr>
						<th>Bereich</th><th>Schritte</th><th>Blocker</th><th>Freigabe</th>
						<th><span class="visually-hidden">Aktion</span></th>
					</tr>
				</thead>
				<tbody>
					{#each w.areas as a (a.id)}
						<tr>
							<td><a href={areaLink(a.id)}>{a.name}</a></td>
							<td>{stepsDone(a)} von 4 fertig</td>
							<td class:bad={a.blockers > 0}>{a.blockers}</td>
							<td>
								{#if a.owners === 0}
									<span class="bad">niemand verantwortlich</span>
								{:else if a.released}
									<span class="good">✓ freigegeben</span>
								{:else}
									{a.ownersReleased} von {a.owners}
								{/if}
							</td>
							<td class="right">
								{#if data.isAdmin}
									<form method="POST" action="?/zuordnen">
										<input type="hidden" name="areaId" value={a.id} />
										<input type="hidden" name="waveId" value="" />
										<button class="btn btn-secondary" type="submit">
											Herausnehmen<span class="visually-hidden">: {a.name}</span>
										</button>
									</form>
								{/if}
							</td>
						</tr>
					{:else}
						<tr><td colspan="5" class="muted">Noch kein Bereich in dieser Welle.</td></tr>
					{/each}
				</tbody>
			</table>
		</div>

		{#if data.isAdmin}
			{#if data.unassigned.length > 0}
				<form method="POST" action="?/zuordnen" class="inline">
					<input type="hidden" name="waveId" value={w.id} />
					<label>
						Bereich hinzufügen
						<select name="areaId" required>
							{#each data.unassigned as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
						</select>
					</label>
					<button class="btn btn-secondary" type="submit">Hinzufügen</button>
				</form>
			{/if}

			<details open={form?.editFor === w.id || form?.deleteFor === w.id}>
				<summary>Welle bearbeiten<span class="visually-hidden">: {w.name}</span></summary>
				<form method="POST" action="?/speichern" class="inline">
					<input type="hidden" name="id" value={w.id} />
					<label>
						Name
						<input
							type="text"
							name="name"
							maxlength="80"
							required
							value={form?.editFor === w.id ? form.editValues.name : w.name}
						/>
					</label>
					<label>
						Stichtag
						<input
							type="date"
							name="cutover"
							value={form?.editFor === w.id ? form.editValues.cutover : dayValue(w.cutoverDate)}
						/>
					</label>
					<label>
						Freigabe bis
						<input
							type="date"
							name="due"
							value={form?.editFor === w.id ? form.editValues.due : dayValue(w.dueDate)}
						/>
					</label>
					<button class="btn btn-secondary" type="submit">Speichern</button>
				</form>
				{#if form?.editFor === w.id}
					<p class="err" role="alert">{Object.values(form.editErrors).join(' ')}</p>
				{/if}

				<form method="POST" action="?/phase" class="inline">
					<input type="hidden" name="id" value={w.id} />
					<label>
						Phase
						<select name="phase" value={w.phase}>
							{#each WAVE_PHASES as p (p)}<option value={p}>{WAVE_PHASE_LABEL[p]}</option>{/each}
						</select>
					</label>
					<button class="btn btn-secondary" type="submit">Phase setzen</button>
					<span class="muted small">
						Ab „Ruhephase“ können die Bereiche ihre Freigabe nicht mehr zurücknehmen.
					</span>
				</form>

				<form method="POST" action="?/loeschen" class="inline">
					<input type="hidden" name="id" value={w.id} />
					<label class="check">
						<input type="checkbox" name="sicher" value="1" />
						Ja, diese Welle löschen
					</label>
					<button class="btn btn-secondary" type="submit">Löschen</button>
				</form>
				{#if form?.deleteFor === w.id}<p class="err" role="alert">{form.deleteError}</p>{/if}
			</details>
		{/if}
	</section>
{:else}
	<section class="card"><p class="muted">Noch keine Welle angelegt.</p></section>
{/each}

{#if data.unassigned.length > 0}
	<section class="card">
		<h2>Bereiche ohne Welle</h2>
		<ul class="plain">
			{#each data.unassigned as a (a.id)}
				<li>
					<a href={areaLink(a.id)}>{a.name}</a>
					<span class="muted small">
						· {stepsDone(a)} von 4 Schritten fertig{a.released ? ' · freigegeben' : ''}
					</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if data.isAdmin}
	<section class="card">
		<h2>Welle anlegen</h2>
		<form method="POST" action="?/anlegen" class="inline">
			<label>
				Name
				<input
					type="text"
					name="name"
					maxlength="80"
					required
					placeholder="Welle 1"
					value={form?.createValues?.name ?? ''}
				/>
			</label>
			<label>
				Stichtag
				<input type="date" name="cutover" value={form?.createValues?.cutover ?? ''} />
			</label>
			<label>
				Freigabe bis
				<input type="date" name="due" value={form?.createValues?.due ?? ''} />
			</label>
			<button class="btn" type="submit">Anlegen</button>
		</form>
		{#if form?.createErrors}
			<p class="err" role="alert">{Object.values(form.createErrors).join(' ')}</p>
		{/if}
	</section>
{/if}

<style>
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
		margin-bottom: 18px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		justify-content: space-between;
		align-items: start;
	}
	h2 {
		margin: 0;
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
		padding: 8px 10px;
		font-size: 12px;
		color: var(--text-muted);
	}
	td {
		border-top: 1px solid var(--border);
		padding: 8px 10px;
		vertical-align: middle;
	}
	.right {
		text-align: right;
	}
	.bad,
	.err {
		color: var(--danger);
	}
	.good {
		color: var(--ok);
	}
	.err {
		font-size: 13px;
		margin: 6px 0 0;
	}
	.inline {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: end;
		margin-top: 12px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-muted);
	}
	.check {
		flex-direction: row;
		align-items: center;
		gap: 8px;
		font-size: 14px;
		color: var(--text);
		min-height: 40px;
	}
	input[type='text'],
	input[type='date'],
	select {
		min-height: 40px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 0 10px;
		font: inherit;
		font-size: 14px;
		background: var(--surface);
		color: var(--text);
	}
	summary {
		cursor: pointer;
		min-height: 40px;
		display: inline-flex;
		align-items: center;
		color: var(--accent);
		text-decoration: underline;
		font-size: 14px;
		margin-top: 8px;
	}
	.plain {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
		line-height: 1.9;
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
</style>
