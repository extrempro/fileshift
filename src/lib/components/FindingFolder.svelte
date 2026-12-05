<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import Icon from './Icon.svelte';
	import MarkedName from './MarkedName.svelte';
	import { copyText } from '#lib/copy.ts';
	import { formatNumber } from '#lib/findings.ts';
	import type { FindingFolder, FindingItem } from '#lib/server/area-view.ts';
	// Schritt 2 der Bereichsansicht: ein Ordner mit den Einträgen, die darin zu beheben sind.
	// Die ersten Einträge kommen mit der Seite, weitere beim Klick.
	let {
		areaId,
		rule,
		folder,
		open = false
	}: {
		areaId: string;
		rule: string;
		folder: FindingFolder;
		/** Anfangs aufgeklappt */
		open?: boolean;
	} = $props();

	const parts = $derived(folder.folder === '' ? [] : folder.folder.split('/'));
	const name = $derived(parts[parts.length - 1] ?? '');
	const above = $derived([folder.sourceName, ...parts.slice(0, -1)]);

	// Nachgeladene Einträge; kommt der Ordner neu vom Server, beginnt die Liste wieder vorn
	let extra = $state<FindingItem[]>([]);
	let busy = $state(false);
	let failed = $state(false);
	let js = $state(false);
	onMount(() => {
		js = true;
	});
	$effect(() => {
		void folder;
		extra = [];
	});
	const items = $derived([...folder.items, ...extra]);
	const left = $derived(Math.max(0, folder.count - items.length));

	async function more() {
		busy = true;
		failed = false;
		try {
			const url =
				resolve('/bereich/[id]/dateien/eintraege', { id: areaId }) +
				`?art=${encodeURIComponent(rule)}&quelle=${folder.sourceId}` +
				`&ordner=${encodeURIComponent(folder.folder)}&ab=${items.length}`;
			const res = await fetch(url);
			if (!res.ok) throw new Error(String(res.status));
			const fresh: FindingItem[] = (await res.json()).items;
			extra = [...extra, ...fresh];
			// Kam nichts mehr, hat sich seit dem Laden etwas geändert: nicht endlos anbieten
			if (fresh.length === 0) failed = true;
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
</script>

<details class="folder" {open}>
	<summary>
		<span class="ico"><Icon name="folder" size={18} /></span>
		<span class="title">
			{#if name}
				<MarkedName {name} />
				<span class="in">in {above.join(' › ')}</span>
			{:else}
				Oberste Ebene von „{folder.sourceName}“
			{/if}
		</span>
		<span class="count">
			{formatNumber(folder.count)}
			{folder.count === 1 ? 'Eintrag' : 'Einträge'}
		</span>
	</summary>
	<div class="body">
		{#if folder.userPath && js}
			<p class="copy">
				<button
					type="button"
					class="btn btn-secondary small-btn"
					onclick={() =>
						copyText(
							folder.userPath!,
							'Der Pfad ist kopiert. Füg ihn im Explorer in die Adresszeile ein.'
						)}
				>
					<Icon name="copy" size={15} /> Pfad kopieren
				</button>
				<span class="muted small upath">{folder.userPath}</span>
			</p>
		{:else if folder.userPath}
			<p class="muted small upath">{folder.userPath}</p>
		{/if}
		<ul>
			{#each items as i (i.name)}
				<li>
					<span class="ico" class:file={!i.isFolder}>
						<Icon name={i.isFolder ? 'folder' : 'file'} size={17} />
					</span>
					<span class="entry">
						<span class="line">
							<MarkedName name={i.name} {rule} />
							<span class="kind">
								{i.isFolder ? 'Ordner' : 'Datei'}{i.hint ? ` · ${i.hint}` : ''}
							</span>
						</span>
						{#if i.suggestion}
							<span class="suggest">
								<span class="muted">Vorschlag:</span>
								<span class="new">{i.suggestion}</span>
								{#if js}
									<button
										type="button"
										class="linkbtn"
										onclick={() => copyText(i.suggestion, 'Der Name ist kopiert.')}
									>
										Namen kopieren<span class="visually-hidden">: {i.suggestion}</span>
									</button>
								{/if}
							</span>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
		{#if left > 0}
			<p class="more">
				{#if js && !failed}
					<button type="button" class="linkbtn" onclick={more} disabled={busy} aria-busy={busy}>
						{busy ? 'Lädt …' : `${formatNumber(Math.min(20, left))} weitere zeigen`}
					</button>
					<span class="muted small">von {formatNumber(left)} weiteren in diesem Ordner</span>
				{:else}
					<span class="muted small">
						{formatNumber(left)} weitere in diesem Ordner. Alle stehen in der Liste zum Herunterladen.
					</span>
				{/if}
			</p>
		{/if}
	</div>
</details>

<style>
	.folder {
		border-top: 1px solid var(--border);
	}
	summary {
		display: grid;
		grid-template-columns: 22px minmax(0, 1fr) auto;
		gap: 8px;
		align-items: start;
		padding: 9px 4px;
		cursor: pointer;
		border-radius: 6px;
	}
	summary:hover {
		background: var(--neutral-soft);
	}
	.ico {
		color: var(--warn);
		display: inline-flex;
		margin-top: 2px;
	}
	.ico.file {
		color: var(--accent);
	}
	.title {
		font-weight: 600;
		min-width: 0;
		overflow-wrap: break-word;
	}
	.in {
		display: block;
		font-weight: 400;
		font-size: 13px;
		color: var(--text-muted);
	}
	.count {
		font-size: 13px;
		color: var(--text-muted);
		white-space: nowrap;
		margin-top: 2px;
	}
	.body {
		padding: 0 4px 12px 34px;
	}
	.copy {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 12px;
		align-items: center;
		margin: 0 0 8px;
	}
	.small-btn {
		min-height: 32px;
		padding: 0 10px;
		font-size: 13px;
		gap: 6px;
	}
	.upath {
		overflow-wrap: anywhere;
		margin: 0 0 8px;
	}
	.copy .upath {
		margin: 0;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: grid;
		grid-template-columns: 22px minmax(0, 1fr);
		gap: 8px;
		padding: 5px 0;
	}
	.entry {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.line {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 12px;
		align-items: baseline;
		justify-content: space-between;
	}
	.kind {
		font-size: 12.5px;
		color: var(--text-muted);
		white-space: nowrap;
	}
	.suggest {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
		align-items: baseline;
		font-size: 13.5px;
	}
	.new {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.more {
		margin: 6px 0 0;
		display: flex;
		flex-wrap: wrap;
		gap: 4px 10px;
		align-items: baseline;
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
