<script lang="ts">
	import { tick, untrack } from 'svelte';
	import FolderTree from './FolderTree.svelte';
	import { resolve } from '$app/paths';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	import { FOLDER_ROLE_LABEL, showsNode, type TreeFilter } from '#lib/setup.ts';
	import type { TreeNode } from '#lib/server/setup.ts';
	// Ordnerbaum zum Einrichten der Bereiche: je Ordner eine Zeile. Einzelheiten und alles, was
	// sich am Ordner tun lässt, zeigt die Seite rechts, sobald der Name angeklickt ist.
	// Unterordner werden beim Aufklappen nachgeladen.
	let {
		nodes,
		level = 1,
		show = 'alle',
		readonly = false,
		currentArea = null,
		keep = '',
		onrefresh,
		reveal = [],
		selected = null,
		onselect
	}: {
		nodes: TreeNode[];
		level?: number;
		/** Filter über dem Baum */
		show?: TreeFilter;
		readonly?: boolean;
		/** Der Bereich, der rechts geöffnet ist: seine Ordner sind hervorgehoben */
		currentArea?: string | null;
		/** Hängt an jede Aktion, damit Bereich und Filter bleiben ("&bereich=…") */
		keep?: string;
		/** Wird gerufen, wenn nachgeladene Unterordner neu vom Server gekommen sind */
		onrefresh?: () => void;
		/** "Quelle/Pfad" aller Ordner, die aufgeklappt sein sollen */
		reveal?: string[];
		/** "Quelle/Pfad" des Ordners, dessen Einzelheiten rechts stehen */
		selected?: string | null;
		/** Ordner gewählt (`byUser`) oder nach einer Änderung neu vom Server gekommen */
		onselect?: (node: TreeNode, byUser: boolean) => void;
	} = $props();

	let open = $state<Record<string, boolean>>({});
	let loaded = $state<Record<string, TreeNode[]>>({});
	let busy = $state<Record<string, boolean>>({});
	let failed = $state<Record<string, boolean>>({});

	const isOpen = (n: TreeNode) => open[n.path] ?? !!n.children;
	const kids = (n: TreeNode) => loaded[n.path] ?? n.children ?? null;
	const pickValue = (n: TreeNode) => `${n.sourceId}/${n.path}`;
	const visible = (n: TreeNode) =>
		showsNode(show, {
			assigned: !!n.assignment,
			container: n.container,
			suggested: !!n.suggestion,
			blockers: n.blockers
		});

	async function fetchKids(n: TreeNode): Promise<TreeNode[]> {
		const url = `${resolve('/api/ordner')}?quelle=${n.sourceId}&pfad=${encodeURIComponent(n.path)}`;
		const res = await fetch(url);
		if (!res.ok) throw new Error(String(res.status));
		return (await res.json()).nodes;
	}

	async function toggle(n: TreeNode) {
		const next = !isOpen(n);
		open[n.path] = next;
		if (!next || kids(n) || busy[n.path]) return;
		busy[n.path] = true;
		failed[n.path] = false;
		try {
			loaded[n.path] = await fetchKids(n);
		} catch {
			failed[n.path] = true;
			open[n.path] = false;
		} finally {
			busy[n.path] = false;
		}
	}

	// Ordner des geöffneten Bereichs und ein Treffer der Suche sollen sichtbar sein:
	// den Weg dorthin einmal aufklappen
	const revealed: Record<string, true> = {};
	$effect(() => {
		const want = reveal;
		for (const n of nodes) {
			const key = pickValue(n);
			if (!want.includes(key) || revealed[key]) continue;
			revealed[key] = true;
			untrack(() => {
				if (!isOpen(n)) void toggle(n);
			});
		}
	});

	// Der gewählte Ordner: Kommt er (neu) vom Server, bekommt die Seite den aktuellen Stand
	$effect(() => {
		const want = selected;
		if (!want) return;
		const hit = nodes.find((n) => pickValue(n) === want);
		if (hit) untrack(() => onselect?.(hit, false));
	});

	// Nach einer Änderung kommen die Ordner neu vom Server: Nachgeladene Unterordner dann auch
	// neu holen, damit ihre Zuordnung stimmt. Aufgeklappt bleibt, was aufgeklappt war.
	let first = true;
	$effect(() => {
		const current = nodes;
		if (first) {
			first = false;
			return;
		}
		untrack(() => {
			for (const n of current) {
				if (!loaded[n.path]) continue;
				fetchKids(n)
					.then(async (fresh) => {
						loaded[n.path] = fresh;
						await tick();
						onrefresh?.();
					})
					.catch(() => {});
			}
		});
	});
</script>

<ul class="level" role={level === 1 ? 'tree' : 'group'}>
	{#each nodes as n (n.path)}
		{@const a = n.assignment}
		{#if visible(n)}
			<li
				role="treeitem"
				aria-expanded={n.hasChildren ? isOpen(n) : undefined}
				aria-selected={selected === pickValue(n)}
				class:mine={!!a && a.areaId === currentArea && currentArea !== null}
			>
				<div class="row" class:sel={selected === pickValue(n)}>
					{#if n.hasChildren}
						<button
							type="button"
							class="twist"
							onclick={() => toggle(n)}
							aria-label="{isOpen(n) ? 'Zuklappen' : 'Aufklappen'}: {n.name}"
						>
							<span aria-hidden="true">{busy[n.path] ? '…' : isOpen(n) ? '▾' : '▸'}</span>
						</button>
					{:else}
						<span class="twist" aria-hidden="true"></span>
					{/if}

					{#if !readonly && !n.container && !a?.own}
						<input
							type="checkbox"
							name="ordner"
							value={pickValue(n)}
							aria-label="{n.name} auswählen"
						/>
					{:else}
						<span class="nocheck" aria-hidden="true"></span>
					{/if}

					<span class="what">
						<button
							type="button"
							class="name"
							onclick={() => onselect?.(n, true)}
							title="Einzelheiten zu „{n.name}“ rechts zeigen"
						>
							{n.name}
						</button>
						{#if n.suggestion}<span class="mark hint">Vorschlag</span>{/if}
						{#if n.old}
							<span
								class="mark old"
								title="Über 90 % der Dateien sind seit drei Jahren unverändert"
							>
								alt
							</span>
						{/if}
						{#if n.blockers > 0}
							<span class="mark stop">
								{formatNumber(n.blockers)}
								{n.blockers === 1 ? 'Hindernis' : 'Hindernisse'}
							</span>
						{/if}
					</span>
					<span class="size">{formatBytes(Number(n.bytes))}</span>
					{#if n.container}
						<span class="mark state">Sammelordner</span>
					{:else if a}
						<span
							class="mark state area"
							class:via={!a.own}
							title={a.own
								? `${a.areaName ?? 'ohne Bereich'} · ${FOLDER_ROLE_LABEL[a.role]}`
								: 'Kommt mit dem Ordner darüber'}
						>
							{a.areaName ?? 'ohne Bereich'} · {a.own ? FOLDER_ROLE_LABEL[a.role] : 'kommt mit'}
						</span>
					{:else}
						<span class="mark state none">ohne Bereich</span>
					{/if}
				</div>
				{#if !readonly}
					<!-- Ohne JavaScript gibt es rechts keine Einzelheiten: Dann stehen die Knöpfe am Ordner -->
					<noscript>
						<div class="acts">
							{#if n.suggestion}
								<button
									class="linkbtn"
									type="submit"
									formaction="?/vorschlag{keep}"
									name="vorschlag"
									value={pickValue(n)}
								>
									Vorschlag übernehmen: {n.suggestion.kind === 'archive' ? 'Archiv' : 'Team'} „{n
										.suggestion.teamName}“
								</button>
							{/if}
							{#if a?.own && a.mappingId && !a.locked}
								<button
									class="linkbtn"
									type="submit"
									formaction="?/aufheben{keep}"
									formnovalidate
									name="aufheben"
									value={a.mappingId}
								>
									Zuordnung aufheben<span class="visually-hidden">: {n.name}</span>
								</button>
							{/if}
							{#if n.container}
								<button
									class="linkbtn"
									type="submit"
									formaction="?/einzeln{keep}"
									name="sammel"
									value={pickValue(n)}
								>
									Kein Sammelordner
								</button>
							{:else if !a && n.hasChildren}
								<button
									class="linkbtn"
									type="submit"
									formaction="?/sammel{keep}"
									name="sammel"
									value={pickValue(n)}
								>
									Als Sammelordner behandeln
								</button>
							{/if}
						</div>
					</noscript>
				{/if}
				{#if failed[n.path]}
					<p class="err indent" role="alert">
						Die Unterordner ließen sich nicht laden. Bitte noch einmal aufklappen.
					</p>
				{/if}
				{#if n.hasChildren && isOpen(n) && kids(n)}
					{#if kids(n)!.length === 0}
						<p class="muted small indent">Keine Unterordner im letzten Scan.</p>
					{:else}
						<FolderTree
							nodes={kids(n)!}
							level={level + 1}
							{show}
							{readonly}
							{currentArea}
							{keep}
							{onrefresh}
							{reveal}
							{selected}
							{onselect}
						/>
					{/if}
				{/if}
			</li>
		{/if}
	{/each}
</ul>

<style>
	.level {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.level:not([role='tree']),
	.indent {
		margin-left: 22px;
	}
	li {
		border-top: 1px solid var(--border);
	}
	.level > li:first-child {
		border-top: 0;
	}
	li.mine > .row {
		background: var(--info-soft);
	}
	.row {
		display: grid;
		grid-template-columns: 26px 18px minmax(0, 1fr) 76px 190px;
		gap: 2px 8px;
		align-items: center;
		padding: 3px 6px;
		border-radius: 6px;
		min-height: 36px;
	}
	@media (max-width: 640px) {
		.row {
			grid-template-columns: 26px 18px minmax(0, 1fr) auto;
		}
		.row .state {
			grid-column: 3 / -1;
			justify-self: start;
		}
	}
	.row.sel {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.twist {
		flex: 0 0 26px;
		height: 26px;
		display: inline-grid;
		place-items: center;
		border: 0;
		background: none;
		color: var(--text-muted);
		border-radius: 6px;
		font-size: 14px;
	}
	button.twist {
		cursor: pointer;
	}
	button.twist:hover {
		background: var(--neutral-soft);
		color: var(--text);
	}
	input[type='checkbox'] {
		margin: 0;
	}
	.what {
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 2px 8px;
		align-items: center;
	}
	.name {
		border: 0;
		background: none;
		padding: 2px 0;
		font: inherit;
		font-weight: 600;
		color: var(--text);
		text-align: left;
		cursor: pointer;
		overflow-wrap: anywhere;
	}
	.name:hover {
		text-decoration: underline;
	}
	.size {
		text-align: right;
		font-size: 12.5px;
		color: var(--text-muted);
		white-space: nowrap;
	}
	.mark {
		font-size: 11.5px;
		font-weight: 600;
		padding: 1px 8px;
		border-radius: 999px;
		background: var(--neutral-soft);
		color: var(--text-muted);
		white-space: nowrap;
	}
	.mark.state {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		text-align: center;
	}
	.mark.area {
		background: var(--ok-soft);
		color: var(--ok);
	}
	.mark.area.via {
		background: none;
		border: 1px dashed var(--border-strong);
		color: var(--text-muted);
		font-weight: 500;
	}
	.mark.none,
	.mark.hint {
		background: var(--info-soft);
		color: var(--info-text);
	}
	.mark.old {
		background: var(--warn-soft);
		color: var(--warn);
	}
	.mark.stop {
		background: var(--danger-soft);
		color: var(--danger);
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		margin: 0 0 6px 58px;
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
