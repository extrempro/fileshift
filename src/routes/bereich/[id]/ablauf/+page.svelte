<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { onMount, tick } from 'svelte';
	import {
		QUIET_ALLOWED_WITHOUT_CLEANUP,
		STEP_HELP,
		TERMS,
		TIMELINE,
		notMoving,
		firstOpenStep,
		type AreaStep
	} from '#lib/area-help.ts';
	import { shareName } from '#lib/findings.ts';
	import { formatDay } from '#lib/move.ts';
	import {
		INTRO_PARTS,
		TEAM_LIMITS,
		TEAM_TERMS,
		daysLeftText,
		targetsText,
		waiting
	} from '#lib/intro.ts';
	let { data } = $props();

	const stepNrs: AreaStep[] = [1, 2, 3, 4, 5];
	const target = $derived(firstOpenStep(data.steps));
	const hrefs = $derived({
		1: resolve('/bereich/[id]', { id: data.area.id }),
		2: resolve('/bereich/[id]/dateien', { id: data.area.id }),
		3: resolve('/bereich/[id]/zugriff', { id: data.area.id }),
		4: resolve('/bereich/[id]/sonderfaelle', { id: data.area.id }),
		5: resolve('/bereich/[id]/freigeben', { id: data.area.id })
	});
	const startLabel = $derived(
		data.locked || data.released
			? 'Zu deinem Bereich'
			: `Mit Schritt ${target} beginnen: ${STEP_HELP[target].label}`
	);
	const current = $derived(data.move?.phase ?? 'preparation');
	const when = (key: string) =>
		key === 'preparation'
			? data.move?.dueDate
				? `bis ${formatDay(data.move.dueDate)}`
				: 'Termin folgt'
			: key === 'cutover'
				? data.move?.cutoverDate
					? formatDay(data.move.cutoverDate)
					: 'Termin folgt'
				: key === 'quiet'
					? 'vor dem Umzugstag'
					: 'nach dem Umzug';
	const others = $derived(data.area.people.filter((p) => p.role !== data.role));
	const todo = $derived(waiting(data.steps));
	const examples = $derived(
		data.facts.examples.length > 0
			? data.facts.examples
			: [
					{ folder: 'Ordner', channel: 'Allgemein' },
					{ folder: 'Ordner', channel: 'Kanal' },
					{ folder: 'Ordner', channel: 'Kanal' }
				]
	);
	const share = $derived(shareName(data.help.shareName));

	// Mit JavaScript ein Teil nach dem anderen; ohne stehen alle untereinander
	let js = $state(false);
	let i = $state(0);
	let headings: HTMLElement[] = $state([]);
	onMount(() => (js = true));
	async function go(n: number) {
		i = Math.max(0, Math.min(INTRO_PARTS.length - 1, n));
		await tick();
		headings[i]?.focus();
	}
	function onKey(e: KeyboardEvent) {
		const el = e.target as HTMLElement;
		// Nur blättern, wenn niemand gerade tippt oder ein Bedienelement mit Pfeiltasten nutzt
		if (!js || e.altKey || e.ctrlKey || e.metaKey) return;
		if (el.closest('input, textarea, select, summary, [contenteditable]')) return;
		if (e.key === 'ArrowRight') go(i + 1);
		else if (e.key === 'ArrowLeft') go(i - 1);
		else if (e.key === 'Escape') goto(hrefs[target]);
	}
	const shown = (k: number) => !js || i === k;
</script>

<svelte:head><title>{data.area.name} · So läuft der Umzug · fileshift</title></svelte:head>

<svelte:window onkeydown={onKey} />

<section class="intro card" class:paged={js} aria-label="So läuft der Umzug">
	{#if js}
		<div class="top">
			<div class="dots">
				{#each INTRO_PARTS as name, k (name)}
					<button
						type="button"
						class="dot"
						class:on={k === i}
						class:seen={k < i}
						aria-label="Teil {k + 1} von {INTRO_PARTS.length}: {name}"
						aria-current={k === i ? 'step' : undefined}
						onclick={() => go(k)}
					></button>
				{/each}
				<span class="muted small">{i + 1} von {INTRO_PARTS.length}</span>
			</div>
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
			<a class="link" href={hrefs[target]}>Überspringen</a>
		</div>
	{/if}

	<div class="parts">
		{#if shown(0)}
			<div class="part">
				<p class="eyebrow rise">{INTRO_PARTS[0]}</p>
				<h2 class="rise d1" tabindex="-1" bind:this={headings[0]}>
					Eure Ablage zieht nach Teams um
				</h2>
				<p class="lead rise d2">
					Die Ordner eures Bereichs kommen vom Laufwerk in Microsoft Teams. Du entscheidest mit,
					wohin was kommt und wer Zugriff hat.
				</p>
				<svg
					viewBox="0 0 640 230"
					class="pic"
					role="img"
					aria-label="Ordner vom Laufwerk wandern in die Kanäle eines Teams"
				>
					<rect x="10" y="10" width="220" height="210" rx="14" class="box-old" />
					<text x="30" y="40" class="title">Laufwerk</text>
					<rect x="410" y="10" width="220" height="210" rx="14" class="box-new" />
					<text x="430" y="40" class="title new">Team</text>
					{#each examples as e, k (k)}
						<path class="folder" d="M38 {66 + 50 * k}h22l6 6h34v30H38z" />
						<text x="112" y={92 + 50 * k} class="name">{e.folder.slice(0, 18)}</text>
						<path class="folder fly f{k + 1}" d="M38 {66 + 50 * k}h22l6 6h34v30H38z" />
						<g class="land l{k + 1}">
							<rect x="430" y={62 + 50 * k} width="180" height="40" rx="8" class="channel" />
							<text x="446" y={87 + 50 * k} class="name">{e.channel.slice(0, 20)}</text>
						</g>
					{/each}
					<path d="M250 115h140" class="way" />
					<path d="M384 108l10 7-10 7" class="way head" />
				</svg>
				<p class="muted rise d3">
					Deine Dateien bleiben, wie sie sind. Es ändert sich der Ort und wer sie öffnen darf. Ihr
					könnt dann gemeinsam an einer Datei arbeiten und ältere Fassungen zurückholen.
				</p>
			</div>
		{/if}

		{#if shown(1)}
			<div class="part">
				<p class="eyebrow rise">{INTRO_PARTS[1]}</p>
				<h2 class="rise d1" tabindex="-1" bind:this={headings[1]}>
					Ein Team ist ein Haus mit Zimmern
				</h2>
				<p class="lead rise d2">
					Statt Ordnern mit eigenen Rechten gibt es Teams und Kanäle. Wer im Haus ist, kommt in alle
					offenen Zimmer.
				</p>
				<svg
					viewBox="0 0 680 210"
					class="pic"
					role="img"
					aria-label="Ein Team als Haus mit drei Kanälen als Zimmern, eines davon abgeschlossen; daneben ein Archiv und die Ablage außerhalb von Teams"
				>
					<g class="rise d2">
						<path d="M20 80 L200 18 L380 80 Z" class="box-new" />
						<rect x="30" y="80" width="340" height="120" rx="6" class="channel" />
						<text x="200" y="62" text-anchor="middle" class="title new">
							Team „{data.area.name.slice(0, 24)}“
						</text>
					</g>
					<g class="land l1">
						<rect x="44" y="96" width="98" height="90" rx="6" class="room" />
						<text x="93" y="146" text-anchor="middle" class="name small">Allgemein</text>
					</g>
					<g class="land l2">
						<rect x="151" y="96" width="98" height="90" rx="6" class="room" />
						<text x="200" y="146" text-anchor="middle" class="name small">Kanal</text>
					</g>
					<g class="land l3">
						<rect x="258" y="96" width="98" height="90" rx="6" class="room private" />
						<text x="307" y="140" text-anchor="middle" class="name small">Kanal</text>
						<text x="307" y="158" text-anchor="middle" class="name small">privat</text>
					</g>
					<g class="rise d4">
						<rect x="420" y="96" width="110" height="90" rx="6" class="box-old" />
						<text x="475" y="146" text-anchor="middle" class="name small">Archiv</text>
					</g>
					<g class="rise d5">
						<rect x="550" y="96" width="120" height="90" rx="6" class="room outside" />
						<text x="610" y="140" text-anchor="middle" class="name small">Ablage</text>
						<text x="610" y="158" text-anchor="middle" class="name small">außerhalb</text>
					</g>
				</svg>
				<dl class="terms team-terms">
					{#each TEAM_TERMS as t, k (t.term)}
						<div class="rise d{Math.min(5, k + 1)}">
							<dt>{t.term}</dt>
							<dd>{t.text}</dd>
						</div>
					{/each}
				</dl>
			</div>
		{/if}

		{#if shown(2)}
			<div class="part">
				<p class="eyebrow rise">{INTRO_PARTS[2]}</p>
				<h2 class="rise d1" tabindex="-1" bind:this={headings[2]}>
					Fünf Grenzen, die ihr kennen solltet
				</h2>
				<p class="lead rise d2">
					fileshift sucht das für euch heraus. In den Schritten seht ihr, wo es euch betrifft.
				</p>
				<ul class="limits">
					{#each TEAM_LIMITS as l, k (l.title)}
						<li class="rise d{k + 1}">
							<span class="value">{l.value}</span>
							<div>
								<p class="strong">{l.title}</p>
								<p class="muted small">{l.text}</p>
							</div>
							<span class="where">Schritt {l.step}</span>
						</li>
					{/each}
				</ul>
			</div>
		{/if}

		{#if shown(3)}
			<div class="part">
				<p class="eyebrow rise">{INTRO_PARTS[3]}</p>
				<h2 class="rise d1" tabindex="-1" bind:this={headings[3]}>{data.area.name}</h2>
				<p class="lead rise d2">
					Du bist {data.role === 'owner' ? 'verantwortlich' : 'Vertretung'}. Du kannst jederzeit
					unterbrechen, alles wird gespeichert.
				</p>
				<div class="tiles">
					<div class="tile rise d2">
						<p class="cap">Ordner</p>
						<p class="big">{data.facts.folders}</p>
						<p class="muted small">{targetsText(data.facts) || 'Die IT ordnet sie noch zu.'}</p>
					</div>
					{#if data.move?.dueDate && !data.released}
						<div class="tile due rise d3">
							<p class="cap">Bitte freigeben bis</p>
							<p class="big">{formatDay(data.move.dueDate)}</p>
							<p class="small">{daysLeftText(new Date(data.move.dueDate), new Date())}</p>
						</div>
					{/if}
					{#if others.length > 0}
						<div class="tile rise d4">
							<p class="cap">
								{data.role === 'owner' ? 'Vertretung' : 'Verantwortlich'}
							</p>
							<p class="mid">{others.map((p) => p.displayName).join(', ')}</p>
							<p class="muted small">
								{data.role === 'owner'
									? 'kann alles vorbereiten, freigeben kannst nur du'
									: 'gibt am Ende frei; du kannst alles vorbereiten'}
							</p>
						</div>
					{/if}
					<div class="tile rise d5">
						<p class="cap">Was auf dich wartet</p>
						<ul class="todo">
							{#each todo as t (t.nr)}
								<li class:done={t.done}>
									<span class="num" aria-hidden={t.count === null ? 'true' : undefined}>
										{t.count ?? (t.done ? '✓' : '·')}
									</span>
									<span>
										{#if t.done}{STEP_HELP[t.nr as AreaStep].label}: erledigt{:else if t.count === null}{STEP_HELP[
												t.nr as AreaStep
											].label}: {t.text}{:else}{t.text}{/if}
									</span>
								</li>
							{/each}
						</ul>
					</div>
				</div>
			</div>
		{/if}

		{#if shown(4)}
			<div class="part">
				<p class="eyebrow rise">{INTRO_PARTS[4]}</p>
				<h2 class="rise d1" tabindex="-1" bind:this={headings[4]}>
					Fünf Schritte, dann gibst du frei
				</h2>
				<p class="lead rise d2">Diese Leiste siehst du oben auf jeder Seite deines Bereichs.</p>
				<svg viewBox="0 0 640 14" class="graph" aria-hidden="true">
					{#each stepNrs as n (n)}
						<rect x={(n - 1) * 130} y="2" width="120" height="8" rx="4" class="track" />
						<rect
							x={(n - 1) * 130}
							y="2"
							width="120"
							height="8"
							rx="4"
							class="fill-up g{n}"
							class:last={n === 5}
						/>
					{/each}
				</svg>
				<ol class="steps">
					{#each stepNrs as n (n)}
						<li class="rise d{n}">
							<span class="nr" class:last={n === 5} aria-hidden="true">{n}</span>
							<div>
								<p class="strong">{STEP_HELP[n].label}</p>
								<p class="muted small">{STEP_HELP[n].short}</p>
							</div>
						</li>
					{/each}
				</ol>
			</div>
		{/if}

		{#if shown(5)}
			<div class="part">
				<p class="eyebrow rise">{INTRO_PARTS[5]}</p>
				<h2 class="rise d1" tabindex="-1" bind:this={headings[5]}>
					Nach deiner Freigabe übernimmt die IT
				</h2>
				<p class="lead rise d2">
					{data.cleanup
						? 'Ihr arbeitet bis zum Umzugstag fast ganz normal weiter.'
						: 'Ihr arbeitet weiter wie immer, bis die IT kopiert.'}
				</p>
				<svg viewBox="0 0 640 40" class="graph timeline-graph" aria-hidden="true">
					<!-- Je Phase ein Punkt über dem Anfang ihrer Spalte -->
					<line x1="12" y1="20" x2="492" y2="20" class="line draw" />
					{#each TIMELINE as t, k (t.key)}
						<circle
							cx={12 + k * 160}
							cy="20"
							r="9"
							class="tl-stop"
							class:now={t.key === current}
							class:pulse={t.key === current}
						/>
					{/each}
				</svg>
				<ol class="phases">
					{#each TIMELINE as t, k (t.key)}
						<li class="rise d{k + 2}" aria-current={t.key === current ? 'step' : undefined}>
							<p class="strong">{t.label}{t.key === current ? ' · jetzt' : ''}</p>
							<p class="when small">{when(t.key)}</p>
							<p class="small">{t.what}</p>
							<p class="muted small">
								{t.key === 'quiet' && !data.cleanup ? QUIET_ALLOWED_WITHOUT_CLEANUP : t.allowed}
							</p>
						</li>
					{/each}
				</ol>
				<details class="notmoving rise d5">
					<summary>Was nicht nach Teams umzieht</summary>
					<p class="small">
						Nichts verschwindet einfach: In Schritt 4 entscheidest du, was damit geschieht. Was
						nicht nach Teams soll, kommt in „{share}“, einen eigenen Ordner eures Bereichs außerhalb
						von Teams.
					</p>
					<dl class="terms">
						{#each notMoving(data.help.shareName) as n (n.title)}
							<div>
								<dt>{n.title}</dt>
								<dd>{n.text}</dd>
							</div>
						{/each}
					</dl>
				</details>
			</div>
		{/if}

		{#if shown(6)}
			<div class="part">
				<p class="eyebrow rise">{INTRO_PARTS[6]}</p>
				<h2 class="rise d1" tabindex="-1" bind:this={headings[6]}>Du bist nicht allein</h2>
				<p class="lead rise d2">
					Unter jedem Schritt steht „IT um Hilfe bitten“. Die Antwort findest du unter
					<a href={resolve('/bereich/[id]/hilfe', { id: data.area.id })}>Hilfe von der IT</a>.
					fileshift ändert und löscht nichts auf dem Laufwerk.
				</p>
				{#if data.help.contact}
					<div class="tile contact rise d3">
						<p class="cap">Ansprechperson</p>
						<p class="pre">{data.help.contact}</p>
					</div>
				{/if}
				{#if data.help.special}
					<p class="pre muted small rise d4">
						<strong>So erreichst du später „{share}“:</strong>
						{data.help.special}
					</p>
				{/if}
				<details class="rise d4">
					<summary>Begriffe</summary>
					<dl class="terms">
						{#each TERMS as t (t.term)}
							<div>
								<dt>{t.term}</dt>
								<dd>{t.meaning}</dd>
							</div>
						{/each}
					</dl>
				</details>
				<p class="muted small rise d5">
					Diese Einführung findest du jederzeit wieder oben unter „So läuft der Umzug“.
				</p>
			</div>
		{/if}
	</div>

	<div class="bottom">
		{#if js && i > 0}
			<button type="button" class="btn btn-secondary" onclick={() => go(i - 1)}>← Zurück</button>
		{:else}
			<span></span>
		{/if}
		{#if js && i < INTRO_PARTS.length - 1}
			<button type="button" class="btn" onclick={() => go(i + 1)}>Weiter →</button>
		{:else}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
			<a class="btn" href={hrefs[target]}>{startLabel} →</a>
		{/if}
	</div>
</section>

<style>
	.intro {
		max-width: 860px;
		margin-inline: auto;
		padding: 0;
		overflow: hidden;
	}
	.top,
	.bottom {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		padding: 14px 24px;
	}
	.top {
		border-bottom: 1px solid var(--border);
	}
	.bottom {
		border-top: 1px solid var(--border);
		background: var(--neutral-soft);
	}
	.dots {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.dot {
		width: 12px;
		height: 12px;
		border-radius: 6px;
		border: 0;
		padding: 0;
		background: var(--border-strong);
		cursor: pointer;
	}
	.dot.seen {
		background: var(--info-border);
	}
	.dot.on {
		width: 28px;
		background: var(--accent);
	}
	/* Ohne JavaScript stehen die Teile untereinander, durch Linien getrennt */
	.part {
		padding: 26px 32px 18px;
	}
	.intro:not(.paged) .part + .part {
		border-top: 1px solid var(--border);
	}
	.paged .part {
		min-height: 440px;
	}
	.eyebrow {
		margin: 0;
		font-size: 13px;
		font-weight: 600;
		color: var(--accent);
	}
	h2 {
		margin: 4px 0 8px;
		font-size: 26px;
	}
	h2:focus {
		outline: none;
	}
	h2:focus-visible {
		outline: 2px solid var(--focus);
	}
	.lead {
		margin: 0 0 18px;
		max-width: 60ch;
	}
	.strong {
		font-weight: 600;
		margin: 0;
	}
	.pre {
		white-space: pre-line;
	}
	.pic,
	.graph {
		width: 100%;
		display: block;
		margin-bottom: 12px;
	}
	.box-old {
		fill: var(--neutral-soft);
		stroke: var(--border-strong);
	}
	.box-new {
		fill: var(--accent-soft);
		stroke: var(--info-border);
	}
	.pic .title {
		font-size: 14px;
		font-weight: 600;
		fill: var(--text-muted);
	}
	.pic .title.new {
		fill: var(--info-text);
	}
	.pic .name {
		font-size: 13px;
		fill: var(--text);
	}
	.folder {
		fill: var(--border-strong);
	}
	.folder.fly {
		fill: var(--accent);
	}
	.channel {
		fill: var(--surface);
		stroke: var(--info-border);
	}
	.way {
		stroke: var(--border-strong);
		stroke-width: 2;
		stroke-dasharray: 6 6;
		fill: none;
	}
	.way.head {
		stroke-dasharray: none;
	}
	.room {
		fill: var(--neutral-soft);
	}
	.room.private {
		fill: var(--warn-soft);
		stroke: var(--warn);
		stroke-dasharray: 4 3;
	}
	.room.outside {
		fill: var(--surface);
		stroke: var(--border-strong);
		stroke-dasharray: 4 3;
	}
	.pic .small {
		font-size: 12px;
	}
	.team-terms {
		margin-top: 12px;
	}
	.limits {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.limits li {
		display: grid;
		grid-template-columns: 120px 1fr auto;
		gap: 14px;
		align-items: center;
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 12px 16px;
	}
	.limits p {
		margin: 0;
	}
	.value {
		font-size: 20px;
		font-weight: 600;
		color: var(--info-text);
		overflow-wrap: anywhere;
	}
	.where {
		font-size: 12px;
		font-weight: 500;
		padding: 4px 10px;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--info-text);
		white-space: nowrap;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 12px;
	}
	.tile {
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 14px 16px;
	}
	.tile p {
		margin: 0;
	}
	.tile.due {
		background: var(--warn-soft);
		border-color: transparent;
	}
	.cap {
		font-size: 13px;
		color: var(--text-subtle);
	}
	.big {
		font-size: 24px;
		font-weight: 600;
	}
	.mid {
		font-size: 17px;
		font-weight: 600;
		margin-top: 4px !important;
	}
	.todo {
		list-style: none;
		margin: 6px 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 4px 10px;
	}
	.todo li {
		display: contents;
	}
	.todo .num {
		font-weight: 600;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.todo .done {
		color: var(--ok);
	}
	.track {
		fill: var(--border);
	}
	.fill-up {
		fill: var(--accent);
	}
	.fill-up.last,
	.nr.last {
		fill: var(--ok);
	}
	.steps,
	.phases {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.steps {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.steps li {
		display: flex;
		gap: 12px;
		align-items: flex-start;
	}
	.steps p {
		margin: 0;
	}
	.nr {
		flex: none;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		display: inline-grid;
		place-items: center;
		font-size: 14px;
		font-weight: 600;
		background: var(--accent-soft);
		color: var(--info-text);
	}
	.nr.last {
		background: var(--ok-soft);
		color: var(--ok);
	}
	.line {
		stroke: var(--info-border);
		stroke-width: 4;
		stroke-linecap: round;
	}
	.tl-stop {
		fill: var(--surface);
		stroke: var(--accent);
		stroke-width: 3;
	}
	.tl-stop.now {
		fill: var(--accent);
	}
	.phases {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 14px;
	}
	.phases p {
		margin: 2px 0 0;
	}
	.phases [aria-current='step'] .strong {
		color: var(--accent);
	}
	.when {
		color: var(--accent);
		font-weight: 500;
	}
	details {
		margin-top: 16px;
	}
	summary {
		cursor: pointer;
		color: var(--accent);
		min-height: 32px;
	}
	.terms {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 10px 24px;
		margin: 8px 0 0;
	}
	.terms dt {
		font-weight: 600;
	}
	.terms dd {
		margin: 2px 0 0;
		color: var(--text-muted);
	}
	.contact {
		margin-bottom: 12px;
	}

	/* Bewegung: einmal beim Öffnen eines Teils, nichts läuft endlos */
	.rise {
		animation: rise 0.5s ease-out both;
	}
	.d1 {
		animation-delay: 0.15s;
	}
	.d2 {
		animation-delay: 0.3s;
	}
	.d3 {
		animation-delay: 0.45s;
	}
	.d4 {
		animation-delay: 0.6s;
	}
	.d5 {
		animation-delay: 0.75s;
	}
	.fly {
		animation: fly 1.6s ease-in-out both;
	}
	.f1 {
		animation-delay: 0.3s;
	}
	.f2 {
		animation-delay: 0.6s;
	}
	.f3 {
		animation-delay: 0.9s;
	}
	.land {
		animation: land 0.4s ease-out both;
	}
	.l1 {
		animation-delay: 1.5s;
	}
	.l2 {
		animation-delay: 1.8s;
	}
	.l3 {
		animation-delay: 2.1s;
	}
	.fill-up {
		transform-box: fill-box;
		transform-origin: left center;
		animation: grow 0.5s ease-out both;
	}
	.g1 {
		animation-delay: 0.2s;
	}
	.g2 {
		animation-delay: 0.45s;
	}
	.g3 {
		animation-delay: 0.7s;
	}
	.g4 {
		animation-delay: 0.95s;
	}
	.g5 {
		animation-delay: 1.2s;
	}
	.draw {
		stroke-dasharray: 560;
		animation: draw 1.4s ease-out both;
	}
	.pulse {
		transform-box: fill-box;
		transform-origin: center;
		animation: pulse 1.2s ease-in-out 1.4s 3;
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(12px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	@keyframes fly {
		0% {
			transform: translateX(0);
			opacity: 1;
		}
		75% {
			transform: translateX(392px);
			opacity: 1;
		}
		100% {
			transform: translateX(392px);
			opacity: 0;
		}
	}
	@keyframes land {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
	@keyframes grow {
		from {
			transform: scaleX(0);
		}
		to {
			transform: scaleX(1);
		}
	}
	@keyframes draw {
		from {
			stroke-dashoffset: 560;
		}
		to {
			stroke-dashoffset: 0;
		}
	}
	@keyframes pulse {
		50% {
			transform: scale(1.5);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.rise,
		.fly,
		.land,
		.fill-up,
		.draw,
		.pulse {
			animation: none;
		}
		.fly {
			opacity: 0;
		}
	}
	@media (max-width: 640px) {
		.part {
			padding: 20px 18px 14px;
		}
		.phases,
		.team-terms {
			grid-template-columns: 1fr;
		}
		.limits li {
			grid-template-columns: 1fr;
			gap: 6px;
		}
		.timeline-graph {
			display: none;
		}
	}
</style>
