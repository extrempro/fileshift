<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import {
		STEP_HELP,
		TERMS,
		TIMELINE,
		notMoving,
		firstOpenStep,
		type AreaStep
	} from '#lib/area-help.ts';
	import { shareName } from '#lib/findings.ts';
	import { formatDay } from '#lib/waves.ts';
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
	// Die Phase der Welle bestimmt, wo ihr gerade steht
	const current = $derived(
		!data.wave || data.wave.phase === 'planning' ? 'preparation' : data.wave.phase
	);
	const when = (key: string) =>
		key === 'preparation'
			? data.wave?.dueDate
				? `bis ${formatDay(data.wave.dueDate)}`
				: 'Termin folgt'
			: key === 'cutover'
				? data.wave?.cutoverDate
					? formatDay(data.wave.cutoverDate)
					: 'Termin folgt'
				: key === 'quiet'
					? 'wenige Tage vor dem Umzug'
					: 'nach dem Umzug';
</script>

<svelte:head><title>{data.area.name} · So läuft der Umzug · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h2>So läuft der Umzug</h2>
		<p class="lead">
			Eure Ordner ziehen vom Laufwerk nach Microsoft Teams. Hier steht, was passiert, was du dafür
			tust und warum.
		</p>
	</div>
	<div class="actions">
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
		<a class="btn" href={hrefs[target]}>
			{data.locked ? 'Zu' : 'Weiter mit'} Schritt {target}: {STEP_HELP[target].label}
			<Icon name="arrow" size={16} />
		</a>
	</div>
</header>

<section class="card">
	<h3>Was passiert</h3>
	<div class="what">
		<div>
			<p class="label">Bisher</p>
			<p><Icon name="drive" /> <strong>Ordner auf dem Laufwerk</strong></p>
			<p class="muted small">Wer was öffnen darf, ist für jeden Ordner einzeln geregelt.</p>
		</div>
		<div class="arrow" aria-hidden="true"><Icon name="arrow" size={24} /></div>
		<div>
			<p class="label">Neu</p>
			<p><Icon name="grid" /> <strong>Teams mit Kanälen</strong></p>
			<p class="muted small">
				Wer im Team ist, sieht dessen Dateien. Ihr könnt gemeinsam an einer Datei arbeiten und
				ältere Fassungen zurückholen.
			</p>
		</div>
	</div>
	<p class="muted small">
		Deine Dateien bleiben deine Dateien: Inhalt und Ordner darunter ziehen unverändert um. Es ändert
		sich der Ort und wer Zugriff hat.
	</p>
</section>

<section class="card">
	<h3>Was du tust: fünf Schritte</h3>
	<ol class="list">
		{#each stepNrs as nr (nr)}
			<li>
				<span class="nr" aria-hidden="true">{nr}</span>
				<div>
					<strong>{STEP_HELP[nr].label}</strong>
					<div class="muted">{STEP_HELP[nr].short}</div>
				</div>
			</li>
		{/each}
	</ol>
	<p class="muted small">
		Am besten gehst du die Schritte der Reihe nach durch. Oben auf jeder Seite steht, was zu tun ist
		und woran du erkennst, dass der Schritt fertig ist. Du kannst jederzeit unterbrechen und später
		weitermachen; alles wird gespeichert. Die Vertretung kann alles vorbereiten, freigeben kann nur,
		wer verantwortlich ist.
	</p>
</section>

<section class="card">
	<h3>Wann was passiert</h3>
	<ol class="timeline">
		{#each TIMELINE as t (t.key)}
			<li class:current={t.key === current} aria-current={t.key === current ? 'step' : undefined}>
				<span class="track"></span>
				<strong>{t.label}{t.key === current ? ' · jetzt' : ''}</strong>
				<span class="muted small">{when(t.key)}</span>
				<p>{t.what}</p>
				<p class="muted small">{t.allowed}</p>
			</li>
		{/each}
	</ol>
</section>

<section class="card">
	<h3>Was nicht nach Teams umzieht</h3>
	<p>
		Nicht alles ist in Teams gut aufgehoben. Nichts davon verschwindet einfach: In Schritt 4
		entscheidest du je Gruppe, was damit geschieht. Was nicht nach Teams soll, kommt in „{shareName(
			data.help.shareName
		)}“: einen eigenen Ordner eures Bereichs, der nicht in Teams liegt.
	</p>
	<dl class="terms">
		{#each notMoving(data.help.shareName) as n (n.title)}
			<div>
				<dt>{n.title}</dt>
				<dd>{n.text}</dd>
			</div>
		{/each}
	</dl>
	{#if data.help.special}
		<p class="special">
			<strong>So erreichst du später „{shareName(data.help.shareName)}“:</strong>
			{data.help.special}
		</p>
	{/if}
</section>

<section class="card">
	<h3>Begriffe</h3>
	<dl class="terms">
		{#each TERMS as t (t.term)}
			<div>
				<dt>{t.term}</dt>
				<dd>{t.meaning}</dd>
			</div>
		{/each}
	</dl>
</section>

<section class="card">
	<h3>Wenn du nicht weiterkommst</h3>
	<p>
		Unter jedem Schritt steht „IT um Hilfe bitten“. Die IT bekommt deine Nachricht; die Antwort
		findest du auf der Seite
		<a href={resolve('/bereich/[id]/hilfe', { id: data.area.id })}>Hilfe von der IT</a>. In Schritt
		1 gibt es zusätzlich „Änderung wünschen“ an jedem Ordner. fileshift ändert und löscht nichts auf
		dem Laufwerk.
	</p>
	{#if data.help.contact}<p class="special">
			<strong>Ansprechperson:</strong>
			{data.help.contact}
		</p>{/if}
</section>

<style>
	.special {
		white-space: pre-line;
		margin-top: 12px;
	}
	.card p {
		margin: 0 0 6px;
	}
	.what {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		gap: 12px 20px;
		align-items: center;
		margin: 8px 0 12px;
	}
	.what p {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.arrow {
		color: var(--text-muted);
	}
	.label {
		font-size: 12px;
		color: var(--text-muted);
	}
	.list {
		list-style: none;
		margin: 8px 0 12px;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.list li {
		display: flex;
		gap: 12px;
		align-items: flex-start;
	}
	.nr {
		display: inline-grid;
		place-items: center;
		width: 26px;
		height: 26px;
		flex: none;
		border-radius: 50%;
		border: 1px solid var(--border-strong);
		font-size: 13px;
		font-weight: 600;
	}
	.timeline {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
		gap: 16px;
	}
	.timeline li {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.timeline .track {
		display: block;
		height: 6px;
		border-radius: 3px;
		background: var(--border-strong);
		margin-bottom: 4px;
	}
	.timeline .current .track {
		background: var(--accent);
	}
	.terms {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 12px 24px;
		margin: 8px 0 0;
	}
	.terms dt {
		font-weight: 600;
	}
	.terms dd {
		margin: 2px 0 0;
		color: var(--text-muted);
	}
	@media (max-width: 640px) {
		.what {
			grid-template-columns: 1fr;
		}
	}
</style>
