<script lang="ts">
	import { resolve } from '$app/paths';
	import MappingForm from '#lib/components/MappingForm.svelte';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	import { MAPPING_STATUS_LABEL, describeTarget } from '#lib/mapping.ts';
	let { data, form } = $props();
	const m = $derived(data.mapping);
	const values = $derived(form?.values ?? { ...m.target, areaId: m.areaId });
</script>

<svelte:head><title>{m.sourcePath} · Mapping · fileshift</title></svelte:head>

<p class="back"><a href={resolve('/it/mapping')}>← Mapping</a></p>
<h1>Zuordnung</h1>
<p class="src">
	<span class="mono">{m.sourcePath}</span>
	<span class="muted">
		· {m.sourceName}
		{#if m.filesTotal !== null && m.bytesTotal !== null}
			· {formatNumber(m.filesTotal)} Dateien · {formatBytes(m.bytesTotal)}
		{/if}
		· Status: {MAPPING_STATUS_LABEL[m.status] ?? m.status}
	</span>
</p>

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
		<form method="POST" action="?/loeschen" class="del">
			<label>
				<input type="checkbox" name="sicher" value="1" />
				Ja, diese Zuordnung löschen
			</label>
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

<style>
	.back {
		margin: 0 0 4px;
		font-size: 13px;
	}
	.src {
		margin: 4px 0 20px;
	}
	.small {
		font-size: 13px;
	}
	section {
		margin-bottom: 20px;
	}
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 13px;
		word-break: break-all;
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
	.del {
		display: flex;
		flex-wrap: wrap;
		gap: 16px;
		align-items: center;
	}
	.del label {
		display: flex;
		gap: 8px;
		align-items: center;
		min-height: 40px;
	}
	.err {
		color: var(--danger);
		font-size: 13px;
	}
</style>
