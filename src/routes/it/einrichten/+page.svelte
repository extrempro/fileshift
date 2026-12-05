<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { afterNavigate } from '$app/navigation';
	import { stay, stayWith } from '#lib/forms.ts';
	import PageGuide from '#lib/components/PageGuide.svelte';
	import { resolve } from '$app/paths';
	import FolderTree from '#lib/components/FolderTree.svelte';
	import RoleFields from '#lib/components/RoleFields.svelte';
	import TeamsPreview from '#lib/components/TeamsPreview.svelte';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	import type { TreeNode } from '#lib/server/setup.ts';
	import {
		ADD_MODE_LABEL,
		ADD_MODE_MEANING,
		FOLDER_ROLE_LABEL,
		PICK_ROLES,
		TREE_FILTERS,
		TREE_FILTER_LABEL,
		ancestors,
		isPickRole,
		pickSummary,
		type AddMode,
		type TreeFilter
	} from '#lib/setup.ts';
	let { data, form } = $props();
	const setup = $derived(data.setup);
	const cov = $derived(data.tree.coverage);
	const pct = $derived(cov.folders > 0 ? Math.round((cov.assigned / cov.folders) * 100) : 0);
	const FORM = 'baum';

	// Adresse dieser Seite mit dem, was bleiben soll: geöffneter Bereich, Filter, Suche
	function query(over: {
		bereich?: string | null;
		zeige?: TreeFilter;
		suche?: string;
		ordner?: string;
	}) {
		const bereich = over.bereich === undefined ? setup?.area.id : over.bereich;
		const zeige = over.zeige ?? data.show;
		const suche = over.suche ?? data.query;
		const parts: [string, string][] = [];
		if (bereich) parts.push(['bereich', bereich]);
		if (zeige !== 'alle') parts.push(['zeige', zeige]);
		if (suche) parts.push(['suche', suche]);
		if (over.ordner) parts.push(['ordner', over.ordner]);
		return parts.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
	}
	const link = (over: Parameters<typeof query>[0]) => {
		const q = query(over);
		return `${resolve('/it/einrichten')}${q ? `?${q}` : ''}`;
	};
	// Hängt an jede Aktion: Ohne JavaScript bleiben Bereich, Filter und Suche erhalten
	const keep = $derived.by(() => {
		const q = query({});
		return q ? `&${q}` : '';
	});
	const counts = $derived<Record<TreeFilter, number>>({
		alle: cov.folders,
		offen: cov.folders - cov.assigned,
		vorschlag: cov.suggested,
		hindernis: cov.blocked
	});

	// Auswahl im Baum: Die Haken stehen im Formular; rechts steht, was daraus wird
	let treeForm = $state<HTMLFormElement>();
	let picked = $state<{ value: string; name: string }[]>([]);
	let roles = $state<Record<string, string>>({});
	let counted = $state(false);
	let mode = $state<AddMode>('channels');
	// svelte-ignore state_referenced_locally
	let areaName = $state(form?.name ?? '');
	function recount() {
		if (!treeForm) return;
		const boxes = treeForm.querySelectorAll<HTMLInputElement>('input[name="ordner"]:checked');
		picked = [...boxes].map((b) => ({
			value: b.value,
			name: b.value.slice(37).split('/').pop() ?? ''
		}));
		counted = true;
	}
	function ticked(e: Event) {
		const el = e.target;
		// Anhaken zeigt rechts die Auswahl, auch wenn gerade ein Ordner geöffnet war
		if (el instanceof HTMLInputElement && el.name === 'ordner') selected = null;
		recount();
	}
	function untick() {
		for (const b of treeForm?.querySelectorAll<HTMLInputElement>('input[name="ordner"]:checked') ??
			[])
			b.checked = false;
		recount();
	}
	const summary = $derived(
		pickSummary(
			mode,
			picked.map((p) => {
				const role = roles[p.value];
				return { name: p.name, role: isPickRole(role) ? role : null };
			}),
			areaName
		)
	);
	const SHOWN = 5;

	// Speichern ohne Neuladen: danach neu zählen; ein neuer Bereich leert das Namensfeld
	const stayHere = stayWith({
		after: (result) => {
			if (result.type === 'redirect') areaName = '';
			recount();
		}
	});
	onMount(() => {
		recount();
	});

	// Der Ordner, dessen Einzelheiten rechts stehen
	let selected = $state<string | null>(null);
	let detail = $state<TreeNode | null>(null);
	let scrollTo = false;
	function choose(key: string) {
		selected = key;
		detail = null;
		scrollTo = true;
	}
	function onselect(node: TreeNode, byUser: boolean) {
		const key = `${node.sourceId}/${node.path}`;
		if (byUser) selected = key;
		if (key !== selected) return;
		detail = node;
		if (scrollTo) {
			scrollTo = false;
			void tick().then(() =>
				treeForm
					?.querySelector('[aria-selected="true"] > .row')
					?.scrollIntoView({ block: 'center' })
			);
		}
	}
	// Ein Treffer der Suche steht in der Adresse: aufklappen und rechts zeigen
	afterNavigate(() => {
		if (data.focus) choose(`${data.focus.sourceId}/${data.focus.path}`);
	});
	const shown = $derived(selected && detail ? detail : null);
	const sourceName = (id: string) => data.tree.sources.find((s) => s.id === id)?.name ?? '';
	const day = (d: Date | null) => (d ? new Date(d).toLocaleDateString('de-DE') : '–');

	const teamName = $derived(setup?.preview.teams[0]?.name ?? '');
	// Aufgeklappt sein soll der Weg zu den Ordnern des geöffneten Bereichs und zum gewählten Ordner
	const reveal = $derived.by(() => {
		const keys: Record<string, true> = {};
		const add = (sourceId: string, path: string) => {
			for (const a of ancestors(path)) keys[`${sourceId}/${a}`] = true;
		};
		for (const f of setup?.folders ?? []) add(f.sourceId, f.sourcePath);
		if (selected) add(selected.slice(0, 36), selected.slice(37));
		return Object.keys(keys);
	});
	const picking = $derived(counted && picked.length > 0);
</script>

<svelte:head><title>Bereiche einrichten · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Bereiche einrichten</h1>
		<p class="lead">
			Links wählst du Ordner aus dem letzten Scan, rechts steht alles Weitere: Hake Ordner an, um
			daraus einen Bereich zu machen, oder klick auf einen Namen, um Einzelheiten zu sehen und die
			Zuordnung zu ändern.
		</p>
	</div>
	<div class="actions">
		<a class="btn btn-secondary" href={resolve('/it/mapping')}>Alle Zuordnungen als Liste</a>
	</div>
</header>

<PageGuide page="einrichten" href={resolve('/it')} />

<details class="card guide">
	<summary>Wann ein Team, wann ein Kanal?</summary>
	<ul>
		<li>
			<strong>Team:</strong> eine Gruppe von Menschen, die zusammenarbeitet. In der Regel ein Team je
			Bereich.
		</li>
		<li><strong>Kanal:</strong> ein Thema dieser Gruppe. Alle im Team sehen ihn.</li>
		<li>
			<strong>Privater Kanal:</strong> ein Thema für einen Teil der Gruppe, zum Beispiel Löhne. Teams
			erlaubt je Team höchstens 30 davon.
		</li>
		<li>
			<strong>Ordner im Kanal:</strong> ein Unterordner, der nichts Eigenes braucht. Er kommt einfach
			mit.
		</li>
		<li><strong>Archiv:</strong> Altes zum Nachschlagen, ohne eigenes Team.</li>
		<li>
			<strong>Neue Ablage:</strong> was nicht nach Teams gehört, etwa Programme oder Datenbanken.
		</li>
	</ul>
</details>

{#snippet pickFields()}
	<fieldset class="modes">
		<legend>Ohne eigene Angabe werden die Ordner</legend>
		{#each ['channels', 'teams'] as const as m (m)}
			<label class="mode">
				<input type="radio" name="als" value={m} form={FORM} bind:group={mode} />
				<span>
					<strong>{ADD_MODE_LABEL[m]}</strong>
					<span class="muted small">{ADD_MODE_MEANING[m]}</span>
				</span>
			</label>
		{/each}
	</fieldset>
	<label>
		Name des neuen Bereichs
		<input type="text" name="name" maxlength="80" form={FORM} bind:value={areaName} />
	</label>
	<button class="btn" type="submit" form={FORM} formaction="?/neu{keep}">
		Neuen Bereich anlegen
	</button>
	{#if data.areas.length > 0}
		<label>
			oder in einen bestehenden Bereich
			<select name="areaId" form={FORM} value={setup?.area.id ?? ''}>
				<option value="">bitte wählen</option>
				{#each data.areas as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
			</select>
		</label>
		<button class="btn btn-secondary" type="submit" form={FORM} formaction="?/hinzu{keep}">
			Hinzufügen
		</button>
	{/if}
{/snippet}

{#snippet becomes(p: { value: string; name: string })}
	<li>
		<label>
			<span class="pname">{p.name}</span>
			<select name="rolle-{p.value}" form={FORM} bind:value={roles[p.value]}>
				<option value="">Vorschlag von fileshift</option>
				{#each PICK_ROLES as r (r)}<option value={r}>{FOLDER_ROLE_LABEL[r]}</option>{/each}
			</select>
		</label>
	</li>
{/snippet}

{#if !data.tree.scanned}
	<p class="note">
		Es gibt noch keinen abgeschlossenen Scan. Starte zuerst die Prüfung im
		<a href={resolve('/it/pruefbericht')}>Prüfbericht</a>.
	</p>
{:else}
	<div class="cols">
		<div class="main">
			<div class="tools">
				<nav class="tabs" aria-label="Ordner filtern">
					{#each TREE_FILTERS as f (f)}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
						<a
							href={link({ zeige: f })}
							aria-current={data.show === f ? 'true' : undefined}
							data-sveltekit-noscroll
							data-sveltekit-keepfocus
						>
							{TREE_FILTER_LABEL[f]}
							<span class="count">{formatNumber(counts[f])}</span>
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/each}
				</nav>
				<form
					method="GET"
					class="search"
					role="search"
					data-sveltekit-noscroll
					data-sveltekit-keepfocus
				>
					{#if setup}<input type="hidden" name="bereich" value={setup.area.id} />{/if}
					{#if data.show !== 'alle'}<input type="hidden" name="zeige" value={data.show} />{/if}
					<label class="visually-hidden" for="suche">Ordner nach Namen suchen</label>
					<input
						id="suche"
						type="search"
						name="suche"
						maxlength="80"
						placeholder="Ordner suchen"
						value={data.query}
					/>
					<button class="btn btn-secondary" type="submit">Suchen</button>
				</form>
			</div>

			{#if data.hits}
				<section class="card hits" aria-label="Treffer der Suche">
					<div class="card-head">
						<h2>
							{data.hits.length === 0
								? 'Kein Ordner'
								: data.hits.length === 1
									? '1 Ordner'
									: `${data.hits.length} Ordner`} mit „{data.query}“ im Namen
						</h2>
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
						<a class="small" href={link({ suche: '' })} data-sveltekit-noscroll>Suche schließen</a>
					</div>
					{#if data.hits.length === 0}
						<p class="muted small">
							Gesucht wird im Namen der Ordner bis zur vierten Ebene, mindestens zwei Zeichen.
						</p>
					{:else}
						<ul class="hitlist">
							{#each data.hits as h (h.sourceId + h.path)}
								<li>
									<!-- eslint-disable svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
									<a
										href={link({ zeige: 'alle', ordner: `${h.sourceId}/${h.path}` })}
										data-sveltekit-noscroll
									>
										{h.name}
									</a>
									<!-- eslint-enable svelte/no-navigation-without-resolve -->
									<span class="muted small where">{h.sourceName} / {h.path}</span>
									<span class="muted small">{formatBytes(Number(h.bytes))}</span>
									<span class="muted small">
										{h.assigned ? (h.areaName ?? '–') : 'ohne Bereich'}
									</span>
								</li>
							{/each}
						</ul>
						{#if data.hits.length >= 30}
							<p class="muted small">Es gibt weitere Treffer. Such genauer, um sie zu sehen.</p>
						{/if}
					{/if}
				</section>
			{/if}

			<form
				method="POST"
				id={FORM}
				class="card tree"
				onchange={ticked}
				bind:this={treeForm}
				use:enhance={stayHere}
			>
				<!-- Die Eingabetaste im Namensfeld legt den Bereich an und löst keinen Knopf im Baum aus -->
				<button
					type="submit"
					formaction="?/neu{keep}"
					class="visually-hidden"
					tabindex="-1"
					aria-hidden="true"
				>
					Neuen Bereich anlegen
				</button>
				<div class="card-head">
					<h2>Ordner</h2>
					<span class="muted small">
						{cov.assigned} von {cov.folders} zugeordnet ({pct} %) ·
						{formatBytes(Number(cov.assignedBytes))} von {formatBytes(Number(cov.bytes))}
					</span>
				</div>

				{#each data.tree.sources as s (s.id)}
					<h3 class="source">Laufwerk „{s.name}“</h3>
					{#if s.nodes.length === 0}
						<p class="muted small">Im letzten Scan gab es hier keine Ordner.</p>
					{:else}
						<FolderTree
							nodes={s.nodes}
							show={data.show}
							readonly={!data.isAdmin}
							currentArea={setup?.area.id ?? null}
							{keep}
							{reveal}
							{selected}
							{onselect}
							onrefresh={recount}
						/>
					{/if}
				{/each}
				{#if data.show !== 'alle' && counts[data.show] === 0}
					<p class="muted">Unter diesem Filter gibt es gerade keinen Ordner.</p>
				{/if}
			</form>
		</div>

		<div class="side">
			{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
			{#if form?.error}<p class="note bad" role="alert">{form.error}</p>{/if}

			{#if shown}
				{@const n = shown}
				{@const a = n.assignment}
				<section class="card" aria-label="Einzelheiten zum Ordner">
					<div class="card-head">
						<h2>{n.name}</h2>
						<button type="button" class="linkbtn" onclick={() => (selected = null)}>
							schließen
						</button>
					</div>
					<p class="muted small path">{sourceName(n.sourceId)} / {n.path}</p>
					<dl class="facts">
						<dt>Größe</dt>
						<dd>
							{formatBytes(Number(n.bytes))} · {formatNumber(n.files)}
							{n.files === 1 ? 'Datei' : 'Dateien'}
						</dd>
						<dt>Zuletzt geändert</dt>
						<dd>
							{day(n.lastModifiedAt)}{n.old ? ' · über 90 % seit drei Jahren unverändert' : ''}
						</dd>
						<dt>Rechte heute</dt>
						<dd>
							{#if n.rights}
								{#each n.rights as r, i (i)}{i > 0 ? ', ' : ''}{r.name} ({r.right}){/each}{n.moreRights >
								0
									? ` und ${n.moreRights} weitere`
									: ''}
								{#if n.rights.length === 0}keine außer der IT{/if}
							{:else}
								wie der Ordner darüber
							{/if}
						</dd>
						<dt>Hindernisse</dt>
						<dd>
							{#if n.blockers > 0}
								{formatNumber(n.blockers)} offen, im Ordner und darunter ·
								<a href={resolve('/it/pruefbericht')}>Prüfbericht</a>
							{:else}
								keine
							{/if}
						</dd>
					</dl>

					{#if n.container}
						<p>
							<strong>Sammelordner:</strong> Zugeordnet werden die Ordner darunter, nicht dieser Ordner
							selbst.
						</p>
						{#if data.isAdmin}
							<button
								class="btn btn-secondary"
								type="submit"
								form={FORM}
								formaction="?/einzeln{keep}"
								name="sammel"
								value="{n.sourceId}/{n.path}"
							>
								Kein Sammelordner mehr
							</button>
						{/if}
					{:else if a?.own && a.mappingId}
						<p>
							Gehört zum Bereich <strong>{a.areaName ?? '–'}</strong> als
							<strong>{FOLDER_ROLE_LABEL[a.role]}</strong>.
						</p>
						{#if setup && a.areaId === setup.area.id}
							{#key `${a.mappingId}/${a.role}`}
								<RoleFields
									areaId={setup.area.id}
									mappingId={a.mappingId}
									name={n.name}
									role={a.role}
									target={a.target}
									names={a.names}
									teamName={teamName || setup.area.name}
									{keep}
									form={FORM}
									locked={!data.isAdmin || a.locked}
									error={form?.roleFor === a.mappingId ? (form.roleError ?? '') : ''}
								/>
							{/key}
						{:else if a.areaId}
							<p class="small">
								<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
								<a href={link({ bereich: a.areaId })} data-sveltekit-noscroll>
									Bereich öffnen, um die Rolle zu ändern
								</a>
							</p>
						{/if}
						{#if data.isAdmin && !a.locked}
							<button
								class="btn btn-secondary"
								type="submit"
								form={FORM}
								formaction="?/aufheben{keep}"
								formnovalidate
								name="aufheben"
								value={a.mappingId}
							>
								Zuordnung aufheben
							</button>
							<p class="muted small">Der Ordner steht danach wieder ohne Bereich da.</p>
						{:else if a.locked && !(setup && a.areaId === setup.area.id)}
							<p class="muted small">
								Das Ziel ist in Microsoft 365 schon angelegt; die Zuordnung lässt sich nicht mehr
								aufheben.
							</p>
						{/if}
					{:else if a}
						<p>
							Kommt mit dem Ordner darüber in den Bereich <strong>{a.areaName ?? '–'}</strong>. Soll
							er etwas Eigenes werden, etwa ein privater Kanal, hake ihn an.
						</p>
					{:else}
						<p><strong>Ohne Bereich.</strong> Hake den Ordner an, um ihn zuzuordnen.</p>
						{#if n.suggestion && data.isAdmin}
							<p>
								Vorschlag: {n.suggestion.kind === 'archive' ? 'Archiv' : 'Team'} „{n.suggestion
									.teamName}“{n.suggestion.channels > 0
									? ` mit ${n.suggestion.channels} ${n.suggestion.channels === 1 ? 'privatem Kanal' : 'privaten Kanälen'}`
									: ''}
							</p>
							<button
								class="btn"
								type="submit"
								form={FORM}
								formaction="?/vorschlag{keep}"
								name="vorschlag"
								value="{n.sourceId}/{n.path}"
							>
								Vorschlag übernehmen
							</button>
						{/if}
						{#if n.hasChildren && data.isAdmin}
							<button
								class="btn btn-secondary"
								type="submit"
								form={FORM}
								formaction="?/sammel{keep}"
								name="sammel"
								value="{n.sourceId}/{n.path}"
								title="Zugeordnet werden dann die Ordner darunter, nicht dieser Ordner selbst"
							>
								Als Sammelordner behandeln
							</button>
						{/if}
					{/if}
				</section>
			{:else}
				{#if data.isAdmin && picking}
					<section class="card pick" aria-label="Auswahl">
						<div class="card-head">
							<h2 aria-live="polite">
								Auswahl: {picked.length === 1 ? '1 Ordner' : `${picked.length} Ordner`}
							</h2>
							<button type="button" class="linkbtn" onclick={untick}>Auswahl aufheben</button>
						</div>
						<h3>Wird zu</h3>
						<ul class="becomes">
							{#each picked.slice(0, SHOWN) as p (p.value)}{@render becomes(p)}{/each}
						</ul>
						{#if picked.length > SHOWN}
							<details>
								<summary>{picked.length - SHOWN} weitere</summary>
								<ul class="becomes">
									{#each picked.slice(SHOWN) as p (p.value)}{@render becomes(p)}{/each}
								</ul>
							</details>
						{/if}
						<p class="sum">{summary}</p>
						{@render pickFields()}
					</section>
				{:else if data.isAdmin}
					<!-- Ohne JavaScript zählt die Seite die Haken nicht: Dann stehen die Felder immer da -->
					<noscript>
						<section class="card pick" aria-label="Auswahl">
							<h2>Mit den angehakten Ordnern</h2>
							{@render pickFields()}
						</section>
					</noscript>
				{/if}

				{#if !picking}
					{#if setup}
						<section class="card">
							<div class="card-head">
								<h2>Bereich „{setup.area.name}“</h2>
								<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
								<a class="small" href={link({ bereich: null })} data-sveltekit-noscroll>
									schließen
								</a>
							</div>
							<h3>So sieht es in Teams aus</h3>
							<TeamsPreview preview={setup.preview} limit={6} />
							{#if setup.preview.privateChannels > 30}
								<p class="note warn">
									Teams erlaubt je Team höchstens 30 private Kanäle. Mach aus einigen einen
									gewöhnlichen Kanal oder ein eigenes Team.
								</p>
							{/if}
							{#if setup.area.released}
								<p class="note warn">
									Dieser Bereich ist schon freigegeben. Änderst du ein Ziel, muss der Bereich neu
									freigeben.
								</p>
							{/if}

							{#if setup.folders.length === 0}
								<p class="muted">Dieser Bereich hat noch keine Ordner. Hake links welche an.</p>
							{:else}
								<details class="more">
									<summary>
										Ordner und Rollen ändern ({setup.folders.length})
									</summary>
									<p class="muted small">
										Klick auf einen Ordner: Der Baum springt dorthin, und du kannst die Rolle ändern
										oder die Zuordnung aufheben.
									</p>
									<ul class="folders">
										{#each setup.folders as f (f.id)}
											<li>
												<button
													type="button"
													class="linkbtn"
													onclick={() => choose(`${f.sourceId}/${f.sourcePath}`)}
												>
													{f.sourcePath.split('/').pop()}
												</button>
												<span class="muted small">{FOLDER_ROLE_LABEL[f.role]}</span>
											</li>
										{/each}
									</ul>
								</details>
							{/if}
							{#if data.isAdmin}
								<details class="more">
									<summary>Bereich auflösen</summary>
									<p class="muted small">
										Alle Ordner stehen danach wieder ohne Bereich da; eingetragene Verantwortliche
										und was der Bereich schon entschieden hat, gehen verloren. Geht nur, solange in
										Microsoft 365 nichts angelegt ist.
									</p>
									<form method="POST" action="?/aufloesen" class="dissolve" use:enhance={stay}>
										<input type="hidden" name="areaId" value={setup.area.id} />
										<label class="check">
											<input type="checkbox" name="sicher" value="1" />
											Ja, Bereich „{setup.area.name}“ auflösen
										</label>
										<button class="btn btn-secondary" type="submit">Bereich auflösen</button>
									</form>
								</details>
							{/if}

							<div class="go">
								<a class="btn" href={resolve('/it/zustaendigkeiten/[id]', { id: setup.area.id })}>
									Weiter: Verantwortliche und Frist eintragen
								</a>
							</div>
						</section>
					{:else}
						<section class="card">
							<h2>Bereiche</h2>
							{#if data.areas.length === 0}
								<p class="muted">
									Noch kein Bereich. Hake links Ordner an, oder klick auf einen Ordner mit der Marke
									„Vorschlag“ und übernimm ihn.
								</p>
							{:else}
								<p class="muted small">
									Wähle einen Bereich, um seine Vorschau zu sehen und seine Ordner zu ändern. Oder
									hake links Ordner an, um einen neuen anzulegen.
								</p>
								<ul class="areas">
									{#each data.areas as a (a.id)}
										<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- link() baut mit resolve() -->
										<li><a href={link({ bereich: a.id })} data-sveltekit-noscroll>{a.name}</a></li>
									{/each}
								</ul>
							{/if}
						</section>
					{/if}
				{/if}
			{/if}
		</div>
	</div>
{/if}

<style>
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(320px, 2fr);
		gap: 16px;
		align-items: start;
	}
	@media (max-width: 1100px) {
		.cols {
			grid-template-columns: 1fr;
		}
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 12px;
	}
	.search {
		display: flex;
		gap: 6px;
		flex: 1 1 220px;
		max-width: 360px;
	}
	.search input {
		min-height: 36px;
	}
	.hits {
		margin-bottom: 12px;
	}
	.hitlist,
	.folders,
	.becomes {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.hitlist li {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 12px;
		align-items: baseline;
		padding: 5px 0;
		border-top: 1px solid var(--border);
	}
	.hitlist li:first-child {
		border-top: 0;
	}
	.hitlist a {
		font-weight: 600;
	}
	.where {
		flex: 1 1 200px;
		overflow-wrap: anywhere;
	}
	.side .note {
		margin: 0 0 12px;
	}
	/* Die Spalte bleibt kurz und klebt; sie scrollt nie selbst */
	.side {
		position: sticky;
		top: 16px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	@media (max-width: 1100px), (max-height: 720px) {
		.side {
			position: static;
		}
	}
	.side .card {
		display: flex;
		flex-direction: column;
		gap: 8px;
		align-items: stretch;
	}
	.side .card > :global(*) {
		margin-top: 0;
		margin-bottom: 0;
	}
	.side .btn {
		align-self: flex-start;
	}
	.side h3 {
		font-size: 14px;
	}
	.path {
		overflow-wrap: anywhere;
	}
	.facts {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 4px 12px;
		font-size: 14px;
	}
	.facts dt {
		color: var(--text-muted);
	}
	.facts dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.becomes li {
		padding: 3px 0;
	}
	.becomes label {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		gap: 8px;
		align-items: center;
		font-weight: 400;
	}
	.pname {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.becomes select {
		min-height: 34px;
		padding-block: 2px;
	}
	.sum {
		color: var(--info-text);
		font-size: 14px;
	}
	.guide ul {
		margin: 10px 0 0;
		padding-left: 20px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.guide summary,
	.more summary,
	.pick summary {
		font-weight: 600;
		cursor: pointer;
	}
	.source {
		margin: 16px 0 6px;
		font-size: 14px;
	}
	.check {
		display: flex;
		flex-direction: row;
		gap: 8px;
		align-items: center;
		font-weight: 400;
	}
	.modes {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.modes legend {
		font-size: 14px;
		font-weight: 600;
		padding: 0;
		margin-bottom: 4px;
	}
	.mode {
		display: flex;
		flex-direction: row;
		gap: 8px;
		align-items: flex-start;
		font-weight: 400;
	}
	.mode > span {
		display: flex;
		flex-direction: column;
	}
	.mode input {
		margin-top: 3px;
		flex: none;
	}
	.areas {
		margin: 0;
		padding-left: 20px;
	}
	.folders li {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
		align-items: baseline;
		padding: 3px 0;
	}
	.more {
		border-top: 1px solid var(--border);
		padding-top: 8px;
	}
	.more[open] summary {
		margin-bottom: 6px;
	}
	.dissolve {
		display: flex;
		flex-direction: column;
		gap: 8px;
		align-items: flex-start;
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
		text-align: left;
	}
	.go {
		border-top: 1px solid var(--border);
		padding-top: 12px;
	}
</style>
