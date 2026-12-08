<script lang="ts">
	import PathLabel from '#lib/components/PathLabel.svelte';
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
<div class="src">
	<PathLabel path={data.path} sourceName={data.sourceName} strong />
	{#if data.folder}
		<p class="muted">
			{formatNumber(data.folder.filesTotal)} Dateien · {formatBytes(data.folder.bytesTotal)}
		</p>
	{/if}
</div>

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
			late={form?.late ?? null}
		/>
	</section>
{/if}
