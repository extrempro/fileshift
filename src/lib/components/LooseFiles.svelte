<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatNumber } from '#lib/findings.ts';
	import PathLabel from '#lib/components/PathLabel.svelte';

	interface Props {
		loose: {
			folders: { sourceId: string; sourceName: string; path: string; files: number }[];
			files: number;
			moved: { sourceId: string; sourceName: string }[];
		};
		/** Übersicht: nur Zahl und Verweis auf „Bereiche einrichten“ */
		compact?: boolean;
	}
	let { loose, compact = false }: Props = $props();
	const SHOWN = 20;
	const files = (n: number) => `${formatNumber(n)} ${n === 1 ? 'Datei' : 'Dateien'}`;
</script>

{#if loose.files > 0 || loose.moved.length > 0}
	<section class="card loose" aria-label="Dateien ohne Ziel">
		{#if loose.files > 0}
			<h2>Dateien ohne Ziel</h2>
			<p>
				{files(loose.files)}
				{loose.files === 1 ? 'liegt' : 'liegen'} direkt in der obersten Ebene eines Laufwerks, in einem
				Sammelordner oder in einem Ordner über den Zuordnungen. {loose.files === 1
					? 'Sie gehört'
					: 'Sie gehören'} zu keinem Bereich: {loose.files === 1 ? 'Sie zieht' : 'Sie ziehen'} nicht um,
				{loose.files === 1 ? 'bekommt' : 'bekommen'} keinen Schreibschutz und {loose.files === 1
					? 'wird'
					: 'werden'} nicht gelöscht.
			</p>
			{#if compact}
				<p>
					<a href={resolve('/it/einrichten')}>In „Bereiche einrichten“ ansehen</a>
				</p>
			{:else}
				<p class="muted small">
					Verschieb sie auf der NAS in einen zugeordneten Ordner oder lösch sie, wenn niemand sie
					braucht. Der nächste Scan zeigt den neuen Stand.
				</p>
				<ul class="plain">
					{#each loose.folders.slice(0, SHOWN) as f (f.sourceId + '/' + f.path)}
						<li>
							{#if f.path === ''}
								<span>{f.sourceName} · oberste Ebene</span>
							{:else}
								<PathLabel path={f.path} sourceName={f.sourceName} />
							{/if}
							<span class="muted small">{files(f.files)}</span>
						</li>
					{/each}
				</ul>
				{#if loose.folders.length > SHOWN}
					<p class="muted small">und {loose.folders.length - SHOWN} weitere Ordner.</p>
				{/if}
			{/if}
		{/if}
		{#if loose.moved.length > 0}
			<h2>Laufwerke, deren Bereiche alle umgezogen sind</h2>
			<p>
				{loose.moved.map((m) => m.sourceName).join(', ')}: Der Schreibschutz gilt nur für die Ordner
				der Bereiche. In der obersten Ebene kann man weiter neue Ordner und Dateien anlegen, die
				dann niemand mehr bemerkt. Sperre auch die oberste Ebene der Freigabe für das Schreiben,
				etwa mit „Schreiben verweigern“ nur für diesen Ordner, ohne Vererbung. fileshift prüft das
				nicht.
			</p>
		{/if}
	</section>
{/if}

<style>
	.loose h2 + p {
		margin-top: 4px;
	}
	.loose h2:not(:first-child) {
		margin-top: 16px;
	}
	.loose li {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 10px;
		align-items: baseline;
		padding: 4px 0;
	}
</style>
