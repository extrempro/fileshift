<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { stay, stayWith } from '#lib/forms.ts';
	import PageGuide from '#lib/components/PageGuide.svelte';
	import { resolve } from '$app/paths';
	import FolderTree from '#lib/components/FolderTree.svelte';
	import TeamsPreview from '#lib/components/TeamsPreview.svelte';
	import { formatBytes } from '#lib/findings.ts';
	import {
		ADD_MODE_LABEL,
		ADD_MODE_MEANING,
		isPickRole,
		pickSummary,
		type AddMode,
		type PickRole
	} from '#lib/setup.ts';
	let { data, form } = $props();
	const setup = $derived(data.setup);
	// Der geöffnete Bereich bleibt offen, auch ohne JavaScript
	const keep = $derived(setup ? `&bereich=${setup.area.id}` : '');
	let onlyOpen = $state(false);
	// Auswahl im Baum: nur für die Leiste unten; ohne JavaScript bleibt sie bedienbar
	let picked = $state<{ name: string; role: PickRole | null }[]>([]);
	let counted = $state(false);
	let mode = $state<AddMode>('channels');
	// svelte-ignore state_referenced_locally
	let areaName = $state(form?.name ?? '');
	let treeForm = $state<HTMLFormElement>();
	function recount() {
		if (!treeForm) return;
		const boxes = treeForm.querySelectorAll<HTMLInputElement>('input[name="ordner"]:checked');
		picked = [...boxes].map((b) => {
			const role = b.closest('.row')?.querySelector('select')?.value;
			return {
				name: b.value.slice(37).split('/').pop() ?? '',
				role: isPickRole(role) ? role : null
			};
		});
		counted = true;
	}
	// Speichern ohne Neuladen: Danach die Leiste neu zählen; ein neuer Bereich leert das Namensfeld
	const stayHere = stayWith({
		after: (result) => {
			if (result.type === 'redirect') areaName = '';
			recount();
		}
	});
	const none = $derived(counted && picked.length === 0);
	// Mit JavaScript ist die Leiste klein, bis etwas angehakt ist
	onMount(() => {
		counted = true;
	});
	const cov = $derived(data.tree.coverage);
	const teamName = $derived(setup?.preview.teams[0]?.name ?? '');
	// Geöffneter Bereich: Rolle direkt am Ordner ändern; der Weg zu seinen Ordnern klappt auf
	const edit = $derived.by(() => {
		if (!setup) return null;
		const reveal: Record<string, true> = {};
		for (const f of setup.folders) {
			const parts = f.sourcePath.split('/');
			for (let i = 1; i < parts.length; i++)
				reveal[`${f.sourceId}/${parts.slice(0, i).join('/')}`] = true;
		}
		return {
			areaId: setup.area.id,
			// Hat der Bereich noch kein Team, heißt es wie der Bereich
			teamName: teamName || setup.area.name,
			reveal: Object.keys(reveal),
			error: form?.roleFor ? { id: form.roleFor, text: form.roleError ?? '' } : null
		};
	});
	const areaHref = (id: string) => `${resolve('/it/einrichten')}?bereich=${id}`;
	const pct = $derived(cov.folders > 0 ? Math.round((cov.assigned / cov.folders) * 100) : 0);
</script>

<svelte:head><title>Bereiche einrichten · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Bereiche einrichten</h1>
		<p class="lead">
			Links siehst du die Ordner aus dem letzten Scan. Hake an, was zusammengehört, und mach daraus
			einen Bereich. Was aus einem Ordner wird (Team, Kanal oder Archiv), legst du direkt am Ordner
			fest; rechts siehst du, wie es in Teams aussieht.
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

{#if !data.tree.scanned}
	<p class="note">
		Es gibt noch keinen abgeschlossenen Scan. Starte zuerst die Prüfung im
		<a href={resolve('/it/pruefbericht')}>Prüfbericht</a>.
	</p>
{:else}
	<div class="cols">
		<form
			method="POST"
			class="card tree"
			onchange={recount}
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
			<label class="check">
				<input type="checkbox" bind:checked={onlyOpen} />
				Nur zeigen, was noch keinen Bereich hat
			</label>

			{#each data.tree.sources as s (s.id)}
				<h3 class="source">Laufwerk „{s.name}“</h3>
				{#if s.nodes.length === 0}
					<p class="muted small">Im letzten Scan gab es hier keine Ordner.</p>
				{:else}
					<FolderTree
						nodes={s.nodes}
						{onlyOpen}
						readonly={!data.isAdmin}
						currentArea={setup?.area.id ?? null}
						{keep}
						{edit}
						onrefresh={recount}
					/>
				{/if}
			{/each}

			{#if data.isAdmin}
				<div class="picked" class:idle={none}>
					<p class="count" aria-live="polite">
						{#if none}
							<span class="muted">
								Hake Ordner an. An jedem angehakten Ordner wählst du gleich, was er wird: Team,
								Kanal, Archiv oder neue Ablage.
							</span>
						{:else}
							<strong>
								{counted ? `${picked.length} Ordner angehakt` : 'Mit den angehakten Ordnern'}
							</strong>
							{#if picked.length > 0}
								<span class="sum">{pickSummary(mode, picked, areaName)}</span>
							{/if}
						{/if}
					</p>
					<fieldset class="modes">
						<legend>Vorschlag für Ordner ohne eigene Angabe</legend>
						{#each ['channels', 'teams'] as const as m (m)}
							<label class="mode">
								<input type="radio" name="als" value={m} bind:group={mode} />
								<span>
									<strong>{ADD_MODE_LABEL[m]}</strong>
									<span class="muted small">{ADD_MODE_MEANING[m]}</span>
								</span>
							</label>
						{/each}
					</fieldset>
					<div class="inline">
						<label class="grow">
							Name des neuen Bereichs
							<input type="text" name="name" maxlength="80" bind:value={areaName} />
						</label>
						<button class="btn" type="submit" formaction="?/neu{keep}" disabled={none}>
							Neuen Bereich anlegen
						</button>
						{#if data.areas.length > 0}
							<label class="grow">
								oder in bestehenden Bereich
								<select name="areaId" value={setup?.area.id ?? ''}>
									<option value="">bitte wählen</option>
									{#each data.areas as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
								</select>
							</label>
							<button
								class="btn btn-secondary"
								type="submit"
								formaction="?/hinzu{keep}"
								disabled={none}
							>
								Hinzufügen
							</button>
						{/if}
					</div>
					<p class="muted small">
						An jedem angehakten Ordner kannst du unter „Wird zu“ selbst festlegen, was er wird.
						Sonst gilt der Vorschlag: Altes wird Archiv, eigene Rechte ergeben einen privaten Kanal.
					</p>
				</div>
			{/if}
		</form>

		<div class="side">
			<!-- Rückmeldungen stehen hier, weil diese Spalte beim Scrollen sichtbar bleibt -->
			{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}
			{#if form?.error}<p class="note bad" role="alert">{form.error}</p>{/if}
			{#if setup}
				<section class="card">
					<div class="card-head">
						<h2>Bereich „{setup.area.name}“</h2>
						<a class="small" href={resolve('/it/einrichten')}>schließen</a>
					</div>
					<h3>So sieht es in Teams aus</h3>
					<TeamsPreview preview={setup.preview} limit={6} />
					{#if setup.preview.privateChannels > 30}
						<p class="note warn">
							Teams erlaubt je Team höchstens 30 private Kanäle. Mach aus einigen einen gewöhnlichen
							Kanal oder ein eigenes Team.
						</p>
					{/if}

					{#if setup.folders.length === 0}
						<p class="muted">Dieser Bereich hat noch keine Ordner. Hake links welche an.</p>
					{:else}
						<p class="muted small">
							Was aus einem Ordner wird, änderst du links direkt am Ordner: Die Ordner dieses
							Bereichs sind dort hervorgehoben.
						</p>
					{/if}
					{#if setup.area.released}
						<p class="note warn">
							Dieser Bereich ist schon freigegeben. Änderst du ein Ziel, muss der Bereich neu
							freigeben.
						</p>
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
							Noch kein Bereich. Hake links Ordner an und wähle „Neuer Bereich aus Auswahl“, oder
							übernimm einen Vorschlag an einem Ordner.
						</p>
					{:else}
						<p class="muted small">
							Wähle einen Bereich, um seine Ordner und ihre Rollen zu sehen.
						</p>
						<ul class="areas">
							{#each data.areas as a (a.id)}
								<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- areaHref() baut mit resolve() -->
								<li><a href={areaHref(a.id)}>{a.name}</a></li>
							{/each}
						</ul>
					{/if}
				</section>
			{/if}
		</div>
	</div>
	{#if data.isAdmin && setup}
		<details class="card undo">
			<summary>Etwas falsch zugeordnet?</summary>
			<ul>
				<li>
					<strong>Ein Ordner ist falsch:</strong> „Zuordnung aufheben“ am Ordner im Baum. Er steht danach
					wieder ohne Bereich da.
				</li>
				<li>
					<strong>Team statt Kanal oder umgekehrt:</strong> am Ordner im Baum bei „Wird zu“ umstellen
					und speichern.
				</li>
				<li>
					<strong>Alles zurück:</strong> Bereich auflösen. Alle Ordner stehen wieder ohne Bereich da;
					eingetragene Verantwortliche und was der Bereich schon entschieden hat, gehen verloren.
				</li>
			</ul>
			<p class="muted small">
				Bis hierhin ist in Microsoft 365 nichts angelegt; das passiert erst unter „Teams“. Danach
				lässt sich die Zuordnung hier nicht mehr aufheben.
			</p>
			<form method="POST" action="?/aufloesen" class="inline" use:enhance={stay}>
				<input type="hidden" name="areaId" value={setup.area.id} />
				<label class="check">
					<input type="checkbox" name="sicher" value="1" />
					Ja, Bereich „{setup.area.name}“ auflösen
				</label>
				<button class="btn btn-secondary" type="submit">Bereich auflösen</button>
			</form>
		</details>
	{/if}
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
	.side .note {
		margin: 0 0 12px;
	}
	/* Die Spalte bleibt kurz und klebt; sie scrollt nie selbst */
	.side {
		position: sticky;
		top: 16px;
	}
	@media (max-width: 1100px), (max-height: 720px) {
		.side {
			position: static;
		}
	}
	.guide ul {
		margin: 10px 0 0;
		padding-left: 20px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.guide summary {
		font-weight: 600;
		cursor: pointer;
	}
	.source {
		margin: 16px 0 6px;
		font-size: 14px;
	}
	.check {
		display: flex;
		gap: 8px;
		align-items: center;
		font-weight: 400;
	}
	/* Die Leiste bleibt am unteren Rand sichtbar, auch wenn der Baum lang ist */
	.picked {
		position: sticky;
		bottom: 0;
		z-index: 2;
		margin: 14px -20px -20px;
		padding: 12px 20px 14px;
		background: var(--surface);
		border-top: 2px solid var(--accent);
		border-radius: 0 0 var(--radius) var(--radius);
		box-shadow: 0 -6px 12px -8px rgb(0 0 0 / 0.25);
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.picked p {
		margin: 0;
	}
	.count {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
	}
	.sum {
		color: var(--info-text);
	}
	.modes {
		border: 0;
		padding: 0;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 6px 16px;
	}
	.modes legend {
		font-size: 13px;
		font-weight: 600;
		padding: 0;
		margin-bottom: 4px;
	}
	.picked.idle > :not(.count) {
		display: none;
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
	.side h3 {
		margin: 16px 0 8px;
	}
	.areas {
		margin: 0;
		padding-left: 20px;
	}
	.undo {
		border-top: 1px solid var(--border);
		margin-top: 8px;
		padding-top: 10px;
	}
	.undo ul {
		margin: 8px 0;
		padding-left: 20px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.go {
		border-top: 1px solid var(--border);
		margin-top: 8px;
		padding-top: 14px;
	}
</style>
