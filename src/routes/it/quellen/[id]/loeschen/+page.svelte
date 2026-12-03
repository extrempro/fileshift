<script lang="ts">
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import Chip from '#lib/components/Chip.svelte';
	import { resolve } from '$app/paths';
	import { formatNumber } from '#lib/findings.ts';
	let { data, form } = $props();
</script>

<svelte:head><title>Quelle löschen · fileshift</title></svelte:head>

<a class="back" href={resolve('/it/quellen')}>← Quellen</a>

<header class="page-head">
	<div>
		<h1>Quelle löschen: {data.name}</h1>
		<p class="lead">
			Entfernt die Quelle aus fileshift, mit allem, was dazu gespeichert ist. Auf dem Laufwerk
			selbst wird nichts gelöscht oder geändert.
		</p>
	</div>
</header>

<section class="card">
	<h2>Das geht mit der Quelle verloren</h2>
	<ul>
		<li>
			<strong>{formatNumber(data.mappings)}</strong>
			{data.mappings === 1 ? 'Zuordnung' : 'Zuordnungen'} im Mapping, samt importierten Berichten und
			Fehlern
		</li>
		<li>
			<strong>{formatNumber(data.folders)}</strong> gescannte Ordner und
			<strong>{formatNumber(data.files)}</strong> Dateien
		</li>
		<li><strong>{formatNumber(data.findings)}</strong> Funde aus dem Prüfbericht</li>
	</ul>
	<p class="muted small">
		Bereiche, Zuständigkeiten und Entscheidungen der Verantwortlichen bleiben erhalten; ihnen fehlen
		danach nur die Ordner dieser Quelle. Rückgängig machen lässt sich das Löschen nicht. Legst du
		die Quelle später neu an, liefert der nächste Scan Ordner, Dateien und Funde wieder; die
		Zuordnungen musst du neu treffen.
	</p>

	{#if data.pending}
		<p class="note ok" role="status">
			<Chip kind="work" label="wird gelöscht" /> Das Löschen ist angestoßen und läuft im Hintergrund.
		</p>
	{:else if data.provisioned > 0}
		<p class="note warn" role="status">
			Für {data.provisioned}
			Ordner dieser Quelle ist schon ein Team oder Kanal angelegt. Die Quelle lässt sich deshalb nicht
			löschen, nur pausieren.
		</p>
	{:else}
		<form method="POST" class="stack" use:enhance={stay}>
			<label>
				Tippe zur Bestätigung den Namen der Quelle: <strong>{data.name}</strong>
				<input
					type="text"
					name="name"
					required
					autocomplete="off"
					maxlength="200"
					aria-invalid={form?.error ? 'true' : undefined}
					aria-describedby={form?.error ? 'e-name' : undefined}
				/>
			</label>
			{#if form?.error}<p class="err" id="e-name" role="alert">{form.error}</p>{/if}
			<div class="buttons">
				<button class="btn btn-danger" type="submit">Quelle endgültig löschen</button>
				<a class="btn btn-secondary" href={resolve('/it/quellen')}>Abbrechen</a>
			</div>
		</form>
	{/if}
</section>
