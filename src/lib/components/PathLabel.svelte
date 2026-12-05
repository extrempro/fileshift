<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';
	import MarkedName from './MarkedName.svelte';
	import { copyText } from '#lib/copy.ts';
	import { splitPath } from '#lib/path-display.ts';
	// Ein Ordner oder eine Datei in der Bereichsansicht: Symbol, Name und darunter, wo er liegt.
	// So ist auf einen Blick klar, was Ordner und was Datei ist und wo der Name aufhört.
	let {
		path,
		sourceName = '',
		kind = 'folder',
		rule = '',
		strong = false,
		copy = null,
		href = ''
	}: {
		/** Pfad relativ zum Laufwerk, mit / getrennt */
		path: string;
		/** Name des Laufwerks; steht vor dem Weg zum Eintrag */
		sourceName?: string;
		kind?: 'folder' | 'file';
		/** Regel, deren Problemstelle im Namen markiert wird */
		rule?: string;
		/** Name hervorgehoben (Überschrift einer Zeile) */
		strong?: boolean;
		/** Pfad für den Explorer; mit Angabe erscheint „Pfad kopieren“ */
		copy?: string | null;
		/** Mit Angabe ist der Name ein Link (die Adresse baut der Aufrufer mit resolve()) */
		href?: string;
	} = $props();
	const parts = $derived(splitPath(path));
	const above = $derived(
		[sourceName ? `Laufwerk „${sourceName}“` : '', ...(parts.folder ? parts.folder.split('/') : [])]
			.filter(Boolean)
			.join(' › ')
	);
	let js = $state(false);
	onMount(() => {
		js = true;
	});
</script>

<span class="entry">
	<span class="ico" class:file={kind === 'file'}>
		<Icon name={kind === 'file' ? 'file' : 'folder'} size={strong ? 19 : 17} />
	</span>
	<span class="text">
		<span class="name" class:strong>
			<span class="visually-hidden">{kind === 'file' ? 'Datei' : 'Ordner'}: </span>
			{#if href}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- der Aufrufer baut die Adresse mit resolve() -->
				<a {href} data-sveltekit-noscroll>
					{#if path}<MarkedName name={parts.name} {rule} />{:else}Oberste Ebene{/if}
				</a>
			{:else if path}
				<MarkedName name={parts.name} {rule} />
			{:else}
				Oberste Ebene
			{/if}
		</span>
		{#if above}<span class="in">in {above}</span>{/if}
		{#if copy && js}
			<button
				type="button"
				class="linkbtn"
				onclick={() =>
					copyText(copy, 'Der Pfad ist kopiert. Füg ihn im Explorer in die Adresszeile ein.')}
			>
				Pfad kopieren<span class="visually-hidden">: {parts.name}</span>
			</button>
		{/if}
	</span>
</span>

<style>
	.entry {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 8px;
		align-items: start;
	}
	.ico {
		color: var(--warn);
		display: inline-flex;
		margin-top: 2px;
	}
	.ico.file {
		color: var(--accent);
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
		align-items: flex-start;
	}
	.name {
		overflow-wrap: break-word;
		max-width: 100%;
	}
	.name a {
		color: var(--text);
	}
	.name.strong {
		font-weight: 600;
		font-size: 16px;
	}
	.in {
		font-size: 13px;
		color: var(--text-muted);
		overflow-wrap: break-word;
		max-width: 100%;
	}
	.linkbtn {
		border: 0;
		background: none;
		padding: 0;
		color: var(--accent);
		font: inherit;
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
		text-decoration: underline;
	}
</style>
