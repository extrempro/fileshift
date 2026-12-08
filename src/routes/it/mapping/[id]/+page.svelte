<script lang="ts">
	import PathLabel from '#lib/components/PathLabel.svelte';
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import { resolve } from '$app/paths';
	import MappingForm from '#lib/components/MappingForm.svelte';
	import LateReason from '#lib/components/LateReason.svelte';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	import { MAPPING_STATUS_LABEL, describeTarget } from '#lib/mapping.ts';
	let { data, form } = $props();
	const m = $derived(data.mapping);
	const values = $derived(form?.values ?? { ...m.target, areaId: m.areaId });
</script>

<svelte:head><title>{m.sourcePath} · Mapping · fileshift</title></svelte:head>

<p class="back"><a href={resolve('/it/mapping')}>← Mapping</a></p>
<h1>Zuordnung</h1>
<div class="src">
	<PathLabel path={m.sourcePath} sourceName={m.sourceName} strong />
	<p class="muted">
		{#if m.filesTotal !== null && m.bytesTotal !== null}
			{formatNumber(m.filesTotal)} Dateien · {formatBytes(m.bytesTotal)} ·
		{/if}
		Status: {MAPPING_STATUS_LABEL[m.status] ?? m.status}
	</p>
</div>

{#if m.missing}
	<p class="note bad" role="status">
		Dieser Ordner fehlt im letzten Scan. Er wurde umbenannt, verschoben oder gelöscht. Lege die
		Zuordnung für den neuen Ordner an und lösche diese Zeile.
	</p>
{/if}
{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
{#if form?.errors}<p class="note bad" role="alert">Bitte prüfe die markierten Felder.</p>{/if}

{#if data.isAdmin}
	<section class="card">
		<h2>Ziel</h2>
		{#key form}
			<MappingForm
				action="?/speichern"
				submitLabel="Speichern"
				{values}
				errors={form?.errors}
				areas={data.areas}
				maxRel={m.maxRel}
				late={form?.late ?? null}
			/>
		{/key}
		<p class="muted small">
			Der Prüfbericht rechnet die Pfadlänge erst beim nächsten Scan mit dem geänderten Ziel neu.
		</p>
	</section>

	<section class="card">
		<h2>Zuordnung löschen</h2>
		<p class="muted small">
			Der Ordner erscheint danach wieder unter „Noch nicht zugeordnet“. An den Dateien ändert sich
			nichts.
		</p>
		<form method="POST" action="?/loeschen" class="del" use:enhance={stay}>
			<label>
				<input type="checkbox" name="sicher" value="1" />
				Ja, diese Zuordnung löschen
			</label>
			{#if form?.deleteLate}
				<LateReason
					areas={form.deleteLate.areas}
					reason={form.deleteLate.reason}
					error={form.deleteLate.error}
					label="Trotzdem löschen"
				/>
			{/if}
			<button class="btn btn-secondary" type="submit">Löschen</button>
		</form>
		{#if form?.deleteError}<p class="err" role="alert">{form.deleteError}</p>{/if}
	</section>
{:else}
	<section class="card">
		<h2>Ziel</h2>
		<p>{describeTarget(m.target)}</p>
		<p class="muted small">Bereich: {m.areaName ?? 'keiner'}</p>
	</section>
{/if}
