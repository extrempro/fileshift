<script lang="ts">
	import { resolve } from '$app/paths';
	import { describeTarget } from '#lib/mapping.ts';
	let { data, form } = $props();
	const a = $derived(data.area);
	const roleLabel = { owner: 'verantwortlich', deputy: 'Vertretung' };
</script>

<svelte:head><title>{a.name} · Zuständigkeiten · fileshift</title></svelte:head>

<p class="back"><a href={resolve('/it/zustaendigkeiten')}>← Zuständigkeiten</a></p>
<h1>{a.name}</h1>
<p class="muted sub">
	{a.shared
		? 'Gemeinsamer Bereich: mehrere Verantwortliche, alle müssen freigeben.'
		: 'Eine verantwortliche Person gibt frei.'}
</p>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
{#if a.missingOwner}
	<p class="note bad" role="status">Dieser Bereich hat noch keine verantwortliche Person.</p>
{/if}

<section class="card">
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
								<form method="POST" action="?/entfernen">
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
		<form method="POST" action="?/zuweisen" class="inline">
			<label class="grow">
				Name oder Anmeldename
				<input
					type="text"
					name="person"
					maxlength="100"
					required
					value={form?.query ?? ''}
					aria-invalid={form?.assignError ? 'true' : undefined}
					aria-describedby={form?.assignError ? 'e-person' : undefined}
				/>
			</label>
			<label>
				Rolle
				<select name="role" value={form?.role ?? 'owner'}>
					<option value="owner">verantwortlich</option>
					<option value="deputy">Vertretung</option>
				</select>
			</label>
			<button class="btn" type="submit">Suchen und zuweisen</button>
		</form>
		{#if form?.assignError}<p class="err" id="e-person" role="alert">{form.assignError}</p>{/if}
		{#if !a.shared}
			<p class="muted small">
				Eine neue verantwortliche Person löst die bisherige ab. Was im Bereich schon entschieden
				wurde, bleibt erhalten.
			</p>
		{/if}

		{#if form?.candidates}
			<form method="POST" action="?/zuweisen" class="pick">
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
			Noch kein Ordner. Ordne im <a href={resolve('/it/mapping')}>Mapping</a> Ordner diesem Bereich zu.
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
		<form method="POST" action="?/speichern" class="inline">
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
		<form method="POST" action="?/loeschen" class="inline">
			<label class="check">
				<input type="checkbox" name="sicher" value="1" />
				Ja, diesen Bereich löschen
			</label>
			<button class="btn btn-secondary" type="submit">Löschen</button>
		</form>
		{#if form?.deleteError}<p class="err" role="alert">{form.deleteError}</p>{/if}
	</section>
{/if}
