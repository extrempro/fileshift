<script lang="ts">
	import PathLabel from '#lib/components/PathLabel.svelte';
	import { userPath } from '#lib/path-display.ts';
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import Chip from '#lib/components/Chip.svelte';
	import SubFolders from '#lib/components/SubFolders.svelte';
	import Why from '#lib/components/Why.svelte';
	import { resolve } from '$app/paths';
	import { formatBytes, formatNumber, shareName } from '#lib/findings.ts';
	import { folderName } from '#lib/setup.ts';
	import { bulkCount, needsDecision, rowState, structureGroups } from '#lib/structure-list.ts';
	let { data, form } = $props();

	const groups = $derived(structureGroups(data.rows, shareName(data.help.shareName)));
	const states = $derived(data.rows.map(rowState));
	const bulk = $derived(bulkCount(data.rows));
	const answers = $derived(states.filter((s) => s === 'answered').length);
	const waiting = $derived(states.filter((s) => s === 'wish').length);
	const date = (d: Date) => new Date(d).toLocaleDateString('de-DE');

	// Filter, Details und Wunschfeld: mit JavaScript ohne Neuladen, sonst über die Adresse
	let onlyOpenSet = $state<boolean | null>(null);
	const onlyOpen = $derived(onlyOpenSet ?? data.onlyOpen);
	let details = $state<Record<string, boolean>>({});
	let wishOpen = $state<Record<string, boolean>>({});
	const showDetails = (id: string) => details[id] ?? data.detailsFor === id;
	const showWish = (id: string) => wishOpen[id] ?? (data.wishFor === id || form?.wishFor === id);
	// Nach dem Senden schließt das Feld; die Zeile zeigt dann „Wunsch bei der IT“
	$effect(() => {
		const sent = form?.sentFor;
		if (sent) wishOpen = { ...wishOpen, [sent]: false };
	});
	const base = $derived(resolve('/bereich/[id]', { id: data.area.id }));
	const href = (key: 'details' | 'wunsch', id: string) =>
		`${base}?${onlyOpen ? 'nur=offen&' : ''}${key}=${id}#z-${id}`;
	function toggle(e: MouseEvent, set: 'details' | 'wunsch', id: string) {
		e.preventDefault();
		if (set === 'details') details = { ...details, [id]: !showDetails(id) };
		else wishOpen = { ...wishOpen, [id]: !showWish(id) };
	}
	const visible = $derived(
		groups
			.map((g) => ({ ...g, shown: g.rows.filter((r) => !onlyOpen || needsDecision(r.state)) }))
			.filter((g) => g.shown.length > 0)
	);
	const groupKind = {
		team: 'Team',
		archive: 'Archiv, ohne eigenes Team',
		share: 'Bleibt außerhalb von Teams'
	};
	const columnNew = {
		team: 'Neuer Ort in Teams',
		archive: 'Neuer Ort im Archiv',
		share: 'Neuer Ort'
	};
	const confirmed = (rows: { state: string }[]) =>
		rows.filter((r) => r.state === 'agreed' || r.state === 'locked').length;
</script>

<svelte:head><title>{data.area.name} · Struktur prüfen · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h2>1. Struktur prüfen</h2>
		<p class="lead">
			Prüf je Ordner, ob der neue Ort in Teams passt. Wenn nicht, schreib der IT kurz, was anders
			sein soll.
		</p>
	</div>
</header>

<Why step={1} />

<fieldset class="lockable" disabled={data.locked}>
	{#if data.rows.length === 0}
		<section class="card">
			<p>
				Für diesen Bereich hat die IT noch keine Ordner eingetragen. Schau später wieder vorbei.
			</p>
		</section>
	{:else}
		<div class="head">
			<div class="card headcard">
				<div class="stand">
					<p>
						<strong>{data.progress.agreed} von {data.progress.total}</strong>
						{data.progress.total === 1 ? 'Ordner' : 'Ordnern'} bestätigt
						{#if answers > 0}
							<span class="muted">
								· {answers === 1
									? '1 Antwort der IT wartet auf dich'
									: `${answers} Antworten der IT warten auf dich`}
							</span>
						{/if}
						{#if waiting > 0}
							<span class="muted">
								· {waiting === 1
									? '1 Wunsch liegt bei der IT'
									: `${waiting} Wünsche liegen bei der IT`}
							</span>
						{/if}
					</p>
					<progress max={data.progress.total} value={data.progress.agreed}>
						{data.progress.agreed} von {data.progress.total}
					</progress>
				</div>
				<form method="GET" action={base}>
					{#if !onlyOpen}<input type="hidden" name="nur" value="offen" />{/if}
					<button
						class="btn btn-secondary toggle"
						type="submit"
						aria-pressed={onlyOpen}
						onclick={(e) => {
							e.preventDefault();
							onlyOpenSet = !onlyOpen;
						}}
					>
						<span class="box" aria-hidden="true">{onlyOpen ? '✓' : ''}</span>
						Nur offene zeigen
					</button>
				</form>
				{#if bulk > 1}
					<form method="POST" action="?/allesPasst" use:enhance={stay}>
						<button class="btn btn-secondary" type="submit">Alle {bulk} offenen passen</button>
					</form>
				{/if}
			</div>
		</div>

		{#if data.progress.done}
			<p class="note ok" role="status">Alle Ordner sind bestätigt. Dieser Schritt ist fertig.</p>
		{/if}

		{#each visible as g (g.key)}
			<section class="card group" aria-labelledby="g-{g.key}">
				<div class="ghead">
					<div>
						<p class="kind">{groupKind[g.kind]}</p>
						<h3 id="g-{g.key}">{g.name}</h3>
					</div>
					<span class="muted small">{confirmed(g.rows)} von {g.rows.length} bestätigt</span>
				</div>
				<div class="cols colhead" aria-hidden="true">
					<span>{columnNew[g.kind]}</span><span>Deine Entscheidung</span><span>Kommt aus</span>
				</div>
				<ul class="rows">
					{#each g.shown as x (x.row.id)}
						{@const r = x.row}
						{@const lastAnswer = r.wishes.find((w) => w.status === 'answered')}
						<li id="z-{r.id}" class="row st-{x.state}">
							<div class="cols">
								<div class="to">
									<p class="place">{x.place}</p>
									<p class="muted small">{x.note}</p>
								</div>
								<div class="decide">
									{#if needsDecision(x.state)}
										<div class="pair" role="group" aria-label="Entscheidung für {r.sourcePath}">
											<form method="POST" action="?/passt" use:enhance={stay}>
												<input type="hidden" name="mappingId" value={r.id} />
												<button class="seg first" type="submit">
													Passt<span class="visually-hidden">: {r.sourcePath}</span>
												</button>
											</form>
											<!-- eslint-disable svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
											<a
												class="seg last"
												href={href('wunsch', r.id)}
												aria-expanded={showWish(r.id)}
												aria-controls="w-{r.id}"
												onclick={(e) => toggle(e, 'wunsch', r.id)}
											>
												Ändern<span class="visually-hidden">: {r.sourcePath}</span>
											</a>
											<!-- eslint-enable svelte/no-navigation-without-resolve -->
										</div>
									{:else if x.state === 'agreed'}
										<Chip kind="done" label="Passt" />
										<form method="POST" action="?/zuruecknehmen" use:enhance={stay}>
											<input type="hidden" name="mappingId" value={r.id} />
											<button class="link small" type="submit">
												Doch nicht<span class="visually-hidden">: {r.sourcePath}</span>
											</button>
										</form>
									{:else if x.state === 'wish'}
										<Chip kind="wait" label="Wunsch bei der IT" />
										<div class="links">
											<form method="POST" action="?/passt" use:enhance={stay}>
												<input type="hidden" name="mappingId" value={r.id} />
												<button class="link small" type="submit">
													Passt doch so<span class="visually-hidden">: {r.sourcePath}</span>
												</button>
											</form>
											<!-- eslint-disable svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
											<a
												class="link small"
												href={href('wunsch', r.id)}
												aria-expanded={showWish(r.id)}
												aria-controls="w-{r.id}"
												onclick={(e) => toggle(e, 'wunsch', r.id)}
											>
												Weiterer Wunsch<span class="visually-hidden">: {r.sourcePath}</span>
											</a>
											<!-- eslint-enable svelte/no-navigation-without-resolve -->
										</div>
									{:else}
										<Chip kind="work" label="In Arbeit" />
									{/if}
								</div>
								<div class="from">
									<p><span aria-hidden="true" class="arrow">←</span> {folderName(r.sourcePath)}</p>
									<!-- eslint-disable svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
									<a
										class="link small"
										href={href('details', r.id)}
										aria-expanded={showDetails(r.id)}
										aria-controls="d-{r.id}"
										onclick={(e) => toggle(e, 'details', r.id)}
									>
										{showDetails(r.id) ? 'Details ausblenden' : 'Details'}<span
											class="visually-hidden"
										>
											: {r.sourcePath}
										</span>
									</a>
									<!-- eslint-enable svelte/no-navigation-without-resolve -->
								</div>
							</div>

							{#if r.missing}
								<p class="flag">
									Diesen Ordner gibt es auf dem Laufwerk nicht mehr unter diesem Namen. Die IT prüft
									das.
								</p>
							{/if}

							{#if x.state === 'answered' && lastAnswer}
								<div class="answer">
									<p class="strong">Die IT hat geantwortet. Passt es jetzt?</p>
									<p><span class="muted">Dein Wunsch:</span> {lastAnswer.text}</p>
									<p><span class="muted">Antwort:</span> {lastAnswer.answer}</p>
								</div>
							{/if}

							{#if showDetails(r.id)}
								<div class="more" id="d-{r.id}">
									<div>
										<p class="label">Bisher</p>
										<PathLabel
											path={r.sourcePath}
											sourceName={r.sourceName}
											copy={userPath(data.userPaths[r.sourceName], r.sourcePath)}
										/>
									</div>
									<div>
										<p class="label">Inhalt</p>
										{#if r.filesTotal !== null && r.bytesTotal !== null}
											<p>{formatNumber(r.filesTotal)} Dateien · {formatBytes(r.bytesTotal)}</p>
										{:else}
											<p class="muted">Noch nicht gezählt</p>
										{/if}
										{#if !r.missing}
											<SubFolders
												endpoint={resolve('/bereich/[id]/ordner', { id: data.area.id })}
												sourceId={r.sourceId}
												path={r.sourcePath}
											/>
										{/if}
									</div>
									{#each r.wishes as w (w.id)}
										<div class="wish">
											<p class="label">
												Dein Wunsch vom {date(w.createdAt)} · {w.status === 'open'
													? 'die IT hat noch nicht geantwortet'
													: 'beantwortet'}
											</p>
											<p>{w.text}</p>
											{#if w.answer}<p><span class="muted">Antwort:</span> {w.answer}</p>{/if}
										</div>
									{/each}
								</div>
							{/if}

							{#if showWish(r.id) && x.state !== 'agreed' && x.state !== 'locked'}
								<form
									method="POST"
									action="?/wunsch"
									class="stack wishform"
									id="w-{r.id}"
									use:enhance={stay}
									data-clear
								>
									<input type="hidden" name="mappingId" value={r.id} />
									<label>
										Was soll für „{folderName(r.sourcePath)}“ anders sein?
										<textarea
											name="text"
											rows="3"
											maxlength="2000"
											required
											aria-invalid={form?.wishFor === r.id ? 'true' : undefined}
											aria-describedby={form?.wishFor === r.id ? `e-${r.id}` : `h-${r.id}`}
											>{form?.wishFor === r.id ? form.wishText : ''}</textarea
										>
									</label>
									{#if form?.wishFor === r.id}
										<p class="err" id="e-{r.id}" role="alert">{form.wishError}</p>
									{:else}
										<p class="muted small" id="h-{r.id}">
											Zum Beispiel: anderer Name, eigener Kanal für einen Unterordner, gehört zu
											einer anderen Abteilung.
										</p>
									{/if}
									<div class="buttons">
										<button class="btn btn-secondary" type="submit">An die IT senden</button>
										<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
										<a class="link" href={base} onclick={(e) => toggle(e, 'wunsch', r.id)}>
											Abbrechen
										</a>
									</div>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
				{#if g.emptyChannels.length > 0 && !onlyOpen}
					<p class="empty muted small">
						Kanal „{g.emptyChannels.join('“, „')}“ bleibt zunächst leer.
					</p>
				{/if}
			</section>
		{:else}
			<p>
				Keine offenen Ordner mehr.
				<button class="link" type="button" onclick={() => (onlyOpenSet = false)}>
					Alle zeigen
				</button>
			</p>
		{/each}
	{/if}
</fieldset>

<style>
	.head {
		position: sticky;
		top: 0;
		z-index: 2;
		background: var(--bg);
		padding: 6px 0;
		margin-bottom: 10px;
	}
	.headcard {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 18px;
		align-items: center;
		padding: 12px 16px;
	}
	.stand {
		flex: 1 1 260px;
		min-width: 0;
	}
	.stand p {
		margin: 0 0 6px;
	}
	.stand progress {
		width: 100%;
	}
	.toggle .box {
		width: 18px;
		height: 18px;
		border-radius: 4px;
		border: 1.5px solid var(--border-strong);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 12px;
	}
	.toggle[aria-pressed='true'] .box {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	.group {
		padding: 0;
		overflow: hidden;
		margin-bottom: 14px;
	}
	.ghead {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: baseline;
		gap: 6px 12px;
		padding: 14px 18px 10px;
	}
	.ghead h3 {
		margin: 2px 0 0;
	}
	.kind,
	.label {
		margin: 0;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-subtle);
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1.2fr) 250px minmax(0, 1fr);
		gap: 16px;
		align-items: center;
		padding: 12px 18px;
	}
	.colhead {
		padding: 6px 18px;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-subtle);
		background: var(--neutral-soft);
		border-top: 1px solid var(--border);
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.row {
		border-top: 1px solid var(--border);
	}
	.row.st-answered {
		box-shadow: inset 3px 0 0 var(--warn);
	}
	.place {
		margin: 0;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.to .small,
	.from p {
		margin: 2px 0 0;
	}
	.from p {
		overflow-wrap: anywhere;
	}
	.arrow {
		color: var(--text-subtle);
	}
	.decide {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
	}
	.pair {
		display: inline-flex;
	}
	.seg {
		display: inline-flex;
		align-items: center;
		min-height: 40px;
		padding: 0 14px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		font: 500 14px/1.2 inherit;
		font-family: inherit;
		text-decoration: none;
		cursor: pointer;
		white-space: nowrap;
	}
	.seg:hover {
		background: var(--bg);
		color: var(--text);
	}
	.seg.first {
		border-radius: 8px 0 0 8px;
	}
	.seg.last {
		border-radius: 0 8px 8px 0;
		margin-left: -1px;
	}
	.seg[aria-expanded='true'] {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--info-text);
		position: relative;
	}
	.seg:focus-visible {
		position: relative;
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 0 14px;
	}
	.link.small {
		font-size: 13px;
		min-height: 32px;
	}
	.answer,
	.more,
	.wishform,
	.flag {
		margin: 0 18px 14px;
	}
	.answer {
		background: var(--warn-soft);
		border-radius: 8px;
		padding: 10px 14px;
	}
	.answer p {
		margin: 0;
	}
	.answer .strong {
		font-weight: 600;
		color: var(--warn);
	}
	.more {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 12px;
		padding: 12px 14px;
		background: var(--neutral-soft);
		border-radius: 8px;
	}
	.more p {
		margin: 2px 0 0;
	}
	.wish {
		grid-column: 1 / -1;
		border-left: 3px solid var(--border-strong);
		padding-left: 12px;
	}
	.wishform {
		padding: 12px 14px;
		border: 1px solid var(--card-border);
		border-radius: 8px;
	}
	.empty {
		margin: 0;
		padding: 10px 18px 14px;
		border-top: 1px solid var(--border);
	}
	@media (max-width: 760px) {
		.cols {
			grid-template-columns: 1fr;
			gap: 8px;
		}
		.colhead {
			display: none;
		}
	}
</style>
