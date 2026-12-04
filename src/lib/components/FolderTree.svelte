<script lang="ts">
	import RoleFields from './RoleFields.svelte';
	import { tick, untrack } from 'svelte';
	import FolderTree from './FolderTree.svelte';
	import { resolve } from '$app/paths';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	import { FOLDER_ROLE_LABEL, PICK_ROLES } from '#lib/setup.ts';
	import type { TreeNode } from '#lib/server/setup.ts';
	// Ordnerbaum zum Einrichten der Bereiche. Unterordner werden beim Aufklappen nachgeladen.
	let {
		nodes,
		level = 1,
		onlyOpen = false,
		readonly = false,
		currentArea = null,
		keep = '',
		onrefresh,
		edit = null
	}: {
		nodes: TreeNode[];
		level?: number;
		/** Nur zeigen, was noch keinen Bereich hat */
		onlyOpen?: boolean;
		readonly?: boolean;
		/** Der Bereich, der rechts geöffnet ist: seine Ordner sind hervorgehoben */
		currentArea?: string | null;
		/** Hängt an jede Aktion, damit der geöffnete Bereich offen bleibt ("&bereich=…") */
		keep?: string;
		/** Wird gerufen, wenn nachgeladene Unterordner neu vom Server gekommen sind */
		onrefresh?: () => void;
		/** Geöffneter Bereich: Seine Ordner zeigen die Rolle zum Ändern und sind aufgeklappt */
		edit?: {
			areaId: string;
			teamName: string;
			/** "Quelle/Pfad" aller Ordner, die aufgeklappt sein sollen */
			reveal: string[];
			error: { id: string; text: string } | null;
		} | null;
	} = $props();

	let open = $state<Record<string, boolean>>({});
	let loaded = $state<Record<string, TreeNode[]>>({});
	let busy = $state<Record<string, boolean>>({});
	let failed = $state<Record<string, boolean>>({});
	// Angehakte Ordner: Dort lässt sich gleich wählen, was daraus wird
	let ticked = $state<Record<string, boolean>>({});

	const isOpen = (n: TreeNode) => open[n.path] ?? !!n.children;
	const kids = (n: TreeNode) => loaded[n.path] ?? n.children ?? null;
	const pickValue = (n: TreeNode) => `${n.sourceId}/${n.path}`;
	const day = (d: Date | null) => (d ? new Date(d).toLocaleDateString('de-DE') : '–');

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

	// Ordner des geöffneten Bereichs sollen sichtbar sein: den Weg dorthin einmal aufklappen
	const revealed: Record<string, true> = {};
	$effect(() => {
		const want = edit?.reveal ?? [];
		for (const n of nodes) {
			const key = `${n.sourceId}/${n.path}`;
			if (!want.includes(key) || revealed[key]) continue;
			revealed[key] = true;
			untrack(() => {
				if (!isOpen(n)) void toggle(n);
			});
		}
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
		{@const hidden = onlyOpen && !!a && !n.container}
		{#if !hidden}
			<li
				role="treeitem"
				aria-expanded={n.hasChildren ? isOpen(n) : undefined}
				aria-selected="false"
				class:mine={!!a && a.areaId === currentArea && currentArea !== null}
			>
				<div class="row">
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
							onchange={(e) => (ticked[n.path] = e.currentTarget.checked)}
						/>
					{:else}
						<span class="nocheck" aria-hidden="true"></span>
					{/if}

					<div class="body">
						<div class="line">
							<span class="name">{n.name}</span>
							{#if n.container}
								<span class="mark">Sammelordner</span>
							{:else if a}
								<span class="mark area" class:via={!a.own}>
									{a.areaName ?? 'ohne Bereich'} · {a.own
										? FOLDER_ROLE_LABEL[a.role]
										: 'kommt mit dem Ordner darüber'}
								</span>
							{:else}
								<span class="mark none">ohne Bereich</span>
							{/if}
							{#if n.old}<span
									class="mark old"
									title="Über 90 % der Dateien sind seit drei Jahren unverändert"
								>
									alt
								</span>{/if}
							{#if n.blockers > 0}
								<span class="mark stop">
									{formatNumber(n.blockers)}
									{n.blockers === 1 ? 'Hindernis' : 'Hindernisse'}
								</span>
							{/if}
						</div>
						<div class="meta">
							{formatBytes(Number(n.bytes))} · {formatNumber(n.files)}
							{n.files === 1 ? 'Datei' : 'Dateien'} · zuletzt geändert {day(n.lastModifiedAt)}
							{#if n.rights}
								· Rechte:
								{#each n.rights as r, i (i)}{i > 0 ? ', ' : ' '}{r.name} ({r.right}){/each}{n.moreRights >
								0
									? ` und ${n.moreRights} weitere`
									: ''}
							{:else}
								· Rechte wie der Ordner darüber
							{/if}
						</div>
						{#if ticked[n.path] && !readonly && !n.container && !a?.own}
							<label class="becomes">
								Wird zu
								<select name="rolle-{pickValue(n)}">
									<option value="">Vorschlag von fileshift</option>
									{#each PICK_ROLES as r (r)}<option value={r}>
											{FOLDER_ROLE_LABEL[r]}
										</option>{/each}
								</select>
							</label>
						{/if}
						{#if edit && a?.own && a.mappingId && a.areaId === edit.areaId}
							<RoleFields
								areaId={edit.areaId}
								mappingId={a.mappingId}
								name={n.name}
								role={a.role}
								target={a.target}
								names={a.names}
								teamName={edit.teamName}
								{keep}
								locked={readonly || a.locked}
								error={edit.error?.id === a.mappingId ? edit.error.text : ''}
							/>
						{/if}
						{#if !readonly}
							<div class="acts">
								{#if n.suggestion}
									<span class="small">
										Vorschlag: {n.suggestion.kind === 'archive' ? 'Archiv' : 'Team'} „{n.suggestion
											.teamName}“{n.suggestion.channels > 0
											? ` mit ${n.suggestion.channels} ${n.suggestion.channels === 1 ? 'privatem Kanal' : 'privaten Kanälen'}`
											: ''}
									</span>
									<button
										class="linkbtn"
										type="submit"
										formaction="?/vorschlag{keep}"
										name="vorschlag"
										value={pickValue(n)}
									>
										Übernehmen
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
										title="Der Ordner steht danach wieder ohne Bereich da"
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
										title="Zugeordnet werden dann die Ordner darunter, nicht dieser Ordner selbst"
									>
										Als Sammelordner behandeln
									</button>
								{/if}
							</div>
						{/if}
						{#if failed[n.path]}
							<p class="err" role="alert">
								Die Unterordner ließen sich nicht laden. Bitte noch einmal aufklappen.
							</p>
						{/if}
					</div>
				</div>
				{#if n.hasChildren && isOpen(n) && kids(n)}
					{#if kids(n)!.length === 0}
						<p class="muted small indent">Keine Unterordner im letzten Scan.</p>
					{:else}
						<FolderTree
							nodes={kids(n)!}
							level={level + 1}
							{onlyOpen}
							{readonly}
							{currentArea}
							{keep}
							{onrefresh}
							{edit}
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
		display: flex;
		gap: 6px;
		align-items: flex-start;
		padding: 7px 6px;
		border-radius: 6px;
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
	input[type='checkbox'],
	.nocheck {
		flex: 0 0 18px;
		margin-top: 5px;
	}
	.body {
		flex: 1;
		min-width: 0;
	}
	.line {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 8px;
		align-items: center;
	}
	.name {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.becomes {
		display: flex;
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin: 6px 0 2px;
		font-size: 13px;
		font-weight: 600;
	}
	.becomes select {
		width: auto;
		max-width: 100%;
		flex: 0 1 auto;
		min-height: 34px;
		padding-block: 2px;
	}
	.meta {
		font-size: 12.5px;
		color: var(--text-muted);
		overflow-wrap: anywhere;
	}
	.mark {
		font-size: 11.5px;
		font-weight: 600;
		padding: 1px 8px;
		border-radius: 999px;
		background: var(--neutral-soft);
		color: var(--text-muted);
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
	.mark.none {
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
		align-items: center;
		margin-top: 2px;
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
