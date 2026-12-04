<script lang="ts">
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	let { data, form } = $props();
	const v = $derived(form?.values ?? data.settings);
	const errors = $derived((form?.errors ?? {}) as Record<string, string>);
	const ro = $derived(!data.isAdmin);
	const nas = $derived({ ...data.nas, ...(form?.nasValues ?? {}) });
	const nasErrors = $derived((form?.nasErrors ?? {}) as Record<string, string>);
</script>

<svelte:head><title>Einstellungen · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Einstellungen</h1>
		<p class="lead">Gelten ab dem nächsten Scan.</p>
	</div>
</header>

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

<form method="POST" action="?/speichern" use:enhance={stay}>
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

<form method="POST" action="?/speicher" id="speicher" use:enhance={stay}>
	<fieldset class="card" disabled={ro}>
		<legend>Speicher in SharePoint</legend>
		<p class="hint">
			fileshift prüft vor dem Export eines Bereichs, ob der Platz reicht. Das Kontingent steht im
			SharePoint Admin Center unter „Aktive Websites“ und muss hier eingetragen werden; Microsoft
			liefert es nicht über die Schnittstelle.
		</p>
		{#if form?.storageMessage}<p class="note ok" role="status">{form.storageMessage}</p>{/if}
		<label>
			Gesamtkontingent (GB)
			<input
				type="text"
				inputmode="decimal"
				name="quotaGb"
				value={data.storage.config.quotaGb ?? ''}
				aria-invalid={form?.storageErrors?.quotaGb ? 'true' : undefined}
			/>
			{#if form?.storageErrors?.quotaGb}<span class="err">{form.storageErrors.quotaGb}</span>{/if}
		</label>
		<label>
			Sicherheitsreserve (Prozent des Kontingents)
			<input
				type="number"
				name="reservePercent"
				min="0"
				max="50"
				value={data.storage.config.reservePercent}
				aria-invalid={form?.storageErrors?.reservePercent ? 'true' : undefined}
			/>
			{#if form?.storageErrors?.reservePercent}
				<span class="err">{form.storageErrors.reservePercent}</span>
			{/if}
		</label>
		<label class="check">
			<input type="checkbox" name="auto" value="1" checked={data.storage.config.auto} />
			Belegten Speicher täglich aus dem Bericht von Microsoft lesen (braucht Reports.Read.All)
		</label>
		<p class="hint">
			{#if data.storage.sample}
				Aktueller Wert: {data.storage.usedGb?.toLocaleString('de-DE', { maximumFractionDigits: 1 })} GB,
				Stand {new Date(data.storage.sample.date).toLocaleDateString('de-DE')}
				({data.storage.sample.source === 'report' ? 'aus dem Bericht' : 'von Hand'}).
			{:else}
				Noch kein Wert vorhanden.
			{/if}
			{#if data.storage.status.error}
				<span class="err">Letzter Versuch, den Bericht zu lesen: {data.storage.status.error}</span>
			{/if}
		</p>
		<label>
			Belegt (GB) von Hand eintragen
			<input
				type="text"
				inputmode="decimal"
				name="usedGb"
				aria-describedby="h-used"
				aria-invalid={form?.storageErrors?.usedGb ? 'true' : undefined}
			/>
			<span class="hint" id="h-used">
				Leer lassen, wenn der Bericht den Wert liefert. Ein Wert hier gilt als Stand von heute.
			</span>
			{#if form?.storageErrors?.usedGb}<span class="err">{form.storageErrors.usedGb}</span>{/if}
		</label>
		{#if data.isAdmin}<button class="btn" type="submit">Angaben speichern</button>{/if}
	</fieldset>
</form>

<form method="POST" action="?/hilfetexte" use:enhance={stay}>
	<fieldset class="card" disabled={ro}>
		<legend>Texte für die Bereiche</legend>
		<p class="hint">
			Diese Texte sehen die Verantwortlichen in ihrer Ansicht. Sie stehen nur in deiner Datenbank.
		</p>
		{#if form?.helpMessage}<p class="note ok" role="status">{form.helpMessage}</p>{/if}
		<label>
			Wer hilft bei Fragen?
			<textarea
				name="contact"
				rows="2"
				maxlength="600"
				placeholder="z. B. Name, Telefon oder Postfach der IT">{data.help.contact}</textarea
			>
		</label>
		<label>
			Wie heißt die neue Ablage für Dateien, die nicht nach Teams umziehen?
			<input
				type="text"
				name="shareName"
				maxlength="60"
				value={data.help.shareName}
				placeholder="Ablage außerhalb von Teams"
				aria-describedby="h-share"
			/>
			<span class="hint" id="h-share">
				Unter diesem Namen erscheint sie in Schritt 4 als Möglichkeit, zum Beispiel „Kommt nach
				„Sonderablage““. Leer lassen für „Ablage außerhalb von Teams“.
			</span>
		</label>
		<label>
			Wie erreicht man die Dateien in dieser Ablage?
			<textarea
				name="special"
				rows="3"
				maxlength="600"
				placeholder="z. B. unter welchem Laufwerksbuchstaben oder Pfad der Ordner des Bereichs zu finden ist"
				>{data.help.special}</textarea
			>
		</label>
		{#if !ro}<div><button class="btn" type="submit">Texte speichern</button></div>{/if}
	</fieldset>
</form>

<form method="POST" action="?/ablage" id="ablage" use:enhance={stay}>
	<fieldset class="card" disabled={ro}>
		<legend>Neue Ablage auf der NAS</legend>
		<p class="hint">
			Für das Skript, das Dateien in die neue Ablage außerhalb von Teams verschiebt. fileshift führt
			es nicht selbst aus; du startest es per SSH auf der NAS. Die Angaben stehen nur in deiner
			Datenbank.
		</p>
		{#if form?.nasMessage}<p class="note ok" role="status">{form.nasMessage}</p>{/if}
		<label>
			Volume der NAS
			<input
				type="text"
				name="volume"
				maxlength="20"
				value={nas.volume}
				placeholder="/volume1"
				aria-invalid={nasErrors.volume ? 'true' : undefined}
				aria-describedby="h-volume"
			/>
			<span class="hint" id="h-volume">
				Quellen und neue Ablage liegen auf demselben Volume. Aus dem UNC-Pfad einer Quelle wird so
				ihr Pfad auf der NAS, zum Beispiel /volume1/abteilungen.
			</span>
			{#if nasErrors.volume}<span class="err" role="alert">{nasErrors.volume}</span>{/if}
		</label>
		<label>
			Name der Freigabe für die neue Ablage
			<input
				type="text"
				name="share"
				maxlength="80"
				value={nas.share}
				placeholder="sonderdaten"
				aria-invalid={nasErrors.share ? 'true' : undefined}
			/>
			{#if nasErrors.share}<span class="err" role="alert">{nasErrors.share}</span>{/if}
		</label>
		<label>
			So schreibt die NAS Konten der Domäne
			<select name="accountFormat" value={nas.accountFormat} aria-describedby="h-format">
				<option value="">bitte wählen</option>
				<option value="backslash">DOMÄNE\name</option>
				<option value="at">name@domäne</option>
			</select>
			<span class="hint" id="h-format">
				Nachsehen auf der NAS mit <code>sudo synoacltool -get "/volume1/…/ein Ordner"</code>: So,
				wie die Konten dort stehen.
			</span>
			{#if nasErrors.accountFormat}<span class="err" role="alert">
					{nasErrors.accountFormat}
				</span>{/if}
		</label>
		<label>
			Name der Domäne, wie er dort steht
			<input
				type="text"
				name="domain"
				maxlength="64"
				value={nas.domain}
				placeholder="FIRMA-A"
				aria-invalid={nasErrors.domain ? 'true' : undefined}
			/>
			{#if nasErrors.domain}<span class="err" role="alert">{nasErrors.domain}</span>{/if}
		</label>
		<label>
			Muster für die Gruppennamen
			<input
				type="text"
				name="groupPattern"
				maxlength="60"
				value={nas.groupPattern}
				aria-invalid={nasErrors.groupPattern ? 'true' : undefined}
				aria-describedby="h-pattern"
			/>
			<span class="hint" id="h-pattern">
				Je Bereich gibt es zwei Gruppen im AD, eine für „ändern“ und eine für „lesen“. {'{bereich}'}
				wird durch den Namen des Bereichs ersetzt (klein, ohne Umlaute), {'{recht}'} durch „aendern“ oder
				„lesen“. Die Gruppen legst du selbst an; die Schritt-für-Schritt-Seite nennt Namen und Mitglieder.
			</span>
			{#if nasErrors.groupPattern}<span class="err" role="alert">
					{nasErrors.groupPattern}
				</span>{/if}
		</label>
		<label>
			Weitere Einträge an jedem Bereichsordner
			<textarea
				name="extraEntries"
				rows="4"
				maxlength="2000"
				spellcheck="false"
				aria-invalid={nasErrors.extraEntries ? 'true' : undefined}
				aria-describedby="h-extra"
				placeholder="group:administrators voll">{nas.extraEntries}</textarea
			>
			<span class="hint" id="h-extra">
				Ein Bereichsordner erbt nichts vom Hauptordner der Freigabe. Zugriff hat nur, wer hier
				steht, und die zwei Gruppen des Bereichs. Je Zeile ein Eintrag in der Schreibweise der NAS,
				dahinter das Recht: „voll“, „aendern“ oder „lesen“. Mindestens ein Eintrag mit „voll“ ist
				nötig, sonst kommt die Verwaltung nicht mehr an die Ordner. Beispiel: <code>
					group:FIRMA-A\Domain Admins voll
				</code>.
			</span>
			{#if nasErrors.extraEntries}<span class="err" role="alert">
					{nasErrors.extraEntries}
				</span>{/if}
		</label>
		<label>
			Wem am Tag des Umzugs das Schreiben verweigert wird
			<input
				type="text"
				name="lockPrincipal"
				maxlength="130"
				spellcheck="false"
				value={nas.lockPrincipal}
				aria-invalid={nasErrors.lockPrincipal ? 'true' : undefined}
				aria-describedby="h-lock"
			/>
			<span class="hint" id="h-lock">
				Für den Schreibschutz der alten Ordner am Tag des Umzugs: die Gruppe, in der alle Konten
				sind, in der Schreibweise der NAS. Beispiel: <code>group:FIRMA-A\Domain Users</code>. Lesen
				bleibt für alle möglich.
			</span>
			{#if nasErrors.lockPrincipal}<span class="err" role="alert">
					{nasErrors.lockPrincipal}
				</span>{/if}
		</label>
		{#if !ro}<div><button class="btn" type="submit">Angaben speichern</button></div>{/if}
	</fieldset>
</form>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 20px;
		max-width: 720px;
		align-items: stretch;
	}
	form > .btn,
	fieldset .btn {
		align-self: flex-start;
	}
	input[type='number'],
	input[inputmode='decimal'] {
		max-width: 160px;
	}
	label.check input {
		width: 18px;
		height: 18px;
	}
	input[aria-invalid='true'] {
		border-color: var(--danger);
	}
	.note ul {
		margin: 6px 0 0;
		padding-left: 18px;
	}
	.note.bad a {
		color: var(--danger);
	}
</style>
