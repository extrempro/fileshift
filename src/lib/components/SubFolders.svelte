<script lang="ts">
	import SubFolders from './SubFolders.svelte';
	import Icon from './Icon.svelte';
	import MarkedName from './MarkedName.svelte';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	import type { SubFolder } from '#lib/server/setup.ts';
	// Unterordner zum Aufklappen, nur zum Ansehen: damit Verantwortliche ihren Ordner wiedererkennen.
	let {
		endpoint,
		sourceId,
		path,
		label = 'Unterordner ansehen',
		depth = 1
	}: {
		/** Adresse, die die Unterordner liefert (ohne Abfrage) */
		endpoint: string;
		sourceId: string;
		path: string;
		label?: string;
		depth?: number;
	} = $props();
	let open = $state(false);
	let nodes = $state<SubFolder[] | null>(null);
	let busy = $state(false);
	let failed = $state(false);
	const day = (d: Date | null) => (d ? new Date(d).toLocaleDateString('de-DE') : '–');

	async function toggle() {
		open = !open;
		if (!open || nodes || busy) return;
		busy = true;
		failed = false;
		try {
			const res = await fetch(`${endpoint}?quelle=${sourceId}&pfad=${encodeURIComponent(path)}`);
			if (!res.ok) throw new Error(String(res.status));
			nodes = (await res.json()).nodes;
		} catch {
			failed = true;
			open = false;
		} finally {
			busy = false;
		}
	}
</script>

<div class="sub">
	<button type="button" class="toggle" onclick={toggle} aria-expanded={open}>
		<span aria-hidden="true">{busy ? '…' : open ? '▾' : '▸'}</span>
		{label}
	</button>
	{#if failed}<p class="err" role="alert">
			Die Unterordner ließen sich nicht laden. Bitte noch einmal versuchen.
		</p>{/if}
	{#if open && nodes}
		{#if nodes.length === 0}
			<p class="muted small">Hier gibt es keine Unterordner.</p>
		{:else}
			<ul>
				{#each nodes as n (n.path)}
					<li>
						<span class="name">
							<span class="ico"><Icon name="folder" size={16} /></span>
							<MarkedName name={n.name} />
						</span>
						<span class="muted small">
							{formatBytes(Number(n.bytes))} · {formatNumber(n.files)}
							{n.files === 1 ? 'Datei' : 'Dateien'} · zuletzt geändert {day(n.lastModifiedAt)}
							{#if n.ownTarget}· hat einen eigenen Ort, siehe eigene Zeile{:else}· kommt mit{/if}
						</span>
						{#if n.hasChildren && depth < 3 && !n.ownTarget}
							<SubFolders
								{endpoint}
								{sourceId}
								path={n.path}
								label="weitere Unterordner"
								depth={depth + 1}
							/>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</div>

<style>
	.sub {
		margin-top: 6px;
	}
	.toggle {
		border: 0;
		background: none;
		padding: 2px 0;
		font: inherit;
		font-size: 13px;
		font-weight: 600;
		color: var(--accent);
		cursor: pointer;
	}
	ul {
		list-style: none;
		margin: 4px 0 0 6px;
		padding: 0 0 0 12px;
		border-left: 2px solid var(--border);
	}
	li {
		padding: 3px 0;
		display: flex;
		flex-direction: column;
	}
	.name {
		font-weight: 600;
		display: flex;
		gap: 6px;
		align-items: flex-start;
		min-width: 0;
	}
	.ico {
		color: var(--warn);
		display: inline-flex;
		margin-top: 3px;
	}
</style>
