<script lang="ts">
	let { data, form } = $props();
	const v = $derived(form?.values ?? data.settings);
	const errors = $derived((form?.errors ?? {}) as Record<string, string>);
	const ro = $derived(!data.isAdmin);
</script>

<svelte:head><title>Einstellungen · fileshift</title></svelte:head>

<div class="head">
	<p class="muted small">Gelten ab dem nächsten Scan.</p>
	<h1>Einstellungen</h1>
</div>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
{#if Object.keys(errors).length > 0}
	<div class="note bad" role="alert">
		<strong>Bitte prüfe die Eingaben:</strong>
		<ul>
			{#each Object.entries(errors) as [key, message] (key)}<li>
					<a href="#{key}">{message}</a>
				</li>{/each}
		</ul>
	</div>
{/if}

<form method="POST" action="?/speichern">
	<fieldset class="card" disabled={ro}>
		<legend>Täglicher Scan</legend>
		<label class="check">
			<input type="checkbox" name="scheduleEnabled" value="1" checked={v.scheduleEnabled} />
			Jeden Tag automatisch scannen
		</label>
		<label>
			Uhrzeit (volle Stunde, 0–23)
			<input
				id="scheduleHour"
				type="number"
				name="scheduleHour"
				min="0"
				max="23"
				required
				value={v.scheduleHour}
				aria-invalid={errors.scheduleHour ? 'true' : undefined}
			/>
		</label>
	</fieldset>

	<fieldset class="card" disabled={ro}>
		<legend>Pfadlänge</legend>
		<p class="muted small">
			SharePoint erlaubt höchstens 400 Zeichen. Solange es für einen Ordner kein Mapping gibt,
			rechnet der Scan mit einer angenommenen Länge des Zielpfads vor dem Ordner.
		</p>
		<label>
			Angenommene Länge des Zielpfads (Zeichen)
			<input
				id="targetPrefixLength"
				type="number"
				name="targetPrefixLength"
				min="1"
				max="399"
				required
				value={v.targetPrefixLength}
				aria-invalid={errors.targetPrefixLength ? 'true' : undefined}
			/>
		</label>
		<label>
			Angenommene Länge des lokalen Sync-Pfads vor dem Ordner (Zeichen)
			<input
				id="localPrefixLength"
				type="number"
				name="localPrefixLength"
				min="1"
				max="254"
				required
				value={v.localPrefixLength}
				aria-invalid={errors.localPrefixLength ? 'true' : undefined}
			/>
		</label>
		<label>
			Warnung ab lokaler Pfadlänge (Zeichen)
			<input
				id="maxLocalPath"
				type="number"
				name="maxLocalPath"
				min="100"
				max="400"
				required
				value={v.maxLocalPath}
				aria-invalid={errors.maxLocalPath ? 'true' : undefined}
			/>
		</label>
	</fieldset>

	<fieldset class="card" disabled={ro}>
		<legend>Dateien</legend>
		<p class="muted small">Dateien über 250 GB sind immer ein Blocker (Grenze von SharePoint).</p>
		<label>
			„Sehr große Datei“ ab (GB)
			<input
				id="warnGb"
				type="text"
				inputmode="decimal"
				name="warnGb"
				required
				value={String(v.warnGb).replace('.', ',')}
				aria-invalid={errors.warnGb ? 'true' : undefined}
			/>
		</label>
		<label class="check">
			<input type="checkbox" name="excludeLnk" value="1" checked={v.excludeLnk} />
			Verknüpfungen (.lnk) automatisch ausschließen
		</label>
	</fieldset>

	<fieldset class="card" disabled={ro}>
		<legend>Berechtigungen</legend>
		<p class="muted small">
			Bis zu dieser Ordnerebene liest der Scan die Rechte. Mehr Ebenen finden mehr Ordner mit
			eigenen Rechten, der Scan dauert aber länger. 0 liest nur die oberste Ebene der Freigabe.
		</p>
		<label>
			Ordnertiefe (0–10)
			<input
				id="aclDepth"
				type="number"
				name="aclDepth"
				min="0"
				max="10"
				required
				value={v.aclDepth}
				aria-invalid={errors.aclDepth ? 'true' : undefined}
			/>
		</label>
	</fieldset>

	{#if data.isAdmin}
		<button class="btn" type="submit">Speichern</button>
	{:else}
		<p class="muted small">Ändern kann die Einstellungen nur die IT-Verwaltung.</p>
	{/if}
</form>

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
	form {
		display: flex;
		flex-direction: column;
		gap: 20px;
		max-width: 640px;
		align-items: flex-start;
	}
	fieldset {
		width: 100%;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	legend {
		font-weight: 700;
		font-size: 16px;
		padding: 0 6px;
	}
	fieldset p {
		margin: 0;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 13px;
		color: var(--text-muted);
	}
	label.check {
		flex-direction: row;
		align-items: center;
		gap: 8px;
		font-size: 14px;
		color: var(--text);
		min-height: 40px;
	}
	label.check input {
		width: 18px;
		height: 18px;
	}
	input[type='number'],
	input[type='text'] {
		min-height: 40px;
		max-width: 160px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 0 10px;
		font: inherit;
		font-size: 14px;
		background: var(--surface);
		color: var(--text);
	}
	input[aria-invalid='true'] {
		border-color: var(--danger);
	}
	.note {
		border-radius: 8px;
		padding: 10px 14px;
		margin: 0 0 16px;
	}
	.note ul {
		margin: 6px 0 0;
		padding-left: 18px;
	}
	.note.ok {
		background: var(--ok-soft);
		color: var(--ok);
	}
	.note.bad {
		background: var(--danger-soft);
		color: var(--danger);
	}
	.note.bad a {
		color: var(--danger);
	}
</style>
