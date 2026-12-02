<script lang="ts">
	import { resolve } from '$app/paths';
	import MappingForm from '#lib/components/MappingForm.svelte';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	let { data, form } = $props();

	const values = $derived(
		form?.values ?? {
			targetKind: 'team' as const,
			teamName: data.suggestedTeam,
			channelName: '',
			channelType: 'standard' as const,
			targetFolder: '',
			areaId: null
		}
	);
</script>

<svelte:head><title>Ordner zuordnen · fileshift</title></svelte:head>

<p class="back"><a href={resolve('/it/mapping')}>← Mapping</a></p>
<h1>Ordner zuordnen</h1>
<p class="src">
	<span class="mono">{data.path}</span>
	<span class="muted">
		· {data.sourceName}
		{#if data.folder}
			· {formatNumber(data.folder.filesTotal)} Dateien · {formatBytes(data.folder.bytesTotal)}
		{/if}
	</span>
</p>

{#if !data.folder}
	<p class="note" role="alert">
		Diesen Ordner gibt es im letzten Scan nicht. Prüfe die Schreibweise (Groß- und Kleinschreibung
		zählt) oder starte einen neuen Scan.
	</p>
{:else if data.exists}
	<p class="note" role="alert">Für diesen Ordner gibt es schon eine Zeile im Mapping.</p>
{:else}
	<section class="card">
		{#if form?.errors}
			<p class="note" role="alert">Bitte prüfe die markierten Felder.</p>
		{/if}
		<MappingForm
			action=""
			submitLabel="Zuordnung anlegen"
			{values}
			errors={form?.errors}
			areas={data.areas}
			maxRel={data.folder.maxRel}
		/>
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
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 13px;
		word-break: break-all;
	}
	.note {
		border: 1px solid var(--danger);
		color: var(--danger);
		border-radius: 8px;
		padding: 10px 14px;
		margin: 0 0 16px;
	}
</style>
