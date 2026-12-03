<script lang="ts">
	import { resolve } from '$app/paths';
	import Chip from '#lib/components/Chip.svelte';
	import NextStep from '#lib/components/NextStep.svelte';
	import ScanProgress from '#lib/components/ScanProgress.svelte';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	import type { ChipKind } from '#lib/icons.ts';
	import { MOVE_PHASE_LABEL, dueText, formatDay } from '#lib/move.ts';
	let { data } = $props();
	const st = $derived(data.storage);
	const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
	const f = $derived(data.flow);

	const links = {
		'/it/quellen': resolve('/it/quellen'),
		'/it/pruefbericht': resolve('/it/pruefbericht'),
		'/it/vorschlaege': resolve('/it/vorschlaege'),
		'/it/zustaendigkeiten': resolve('/it/zustaendigkeiten'),
		'/it/rueckfragen': resolve('/it/rueckfragen'),

		'/it/teams': resolve('/it/teams'),
		'/it/mapping': resolve('/it/mapping')
	};
	const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

	// Der Ablauf in fünf Kacheln, in der Reihenfolge des Menüs
	const phases = $derived.by(() => {
		const n = data.scan?.numbers;
		const folders = f.mapped + f.unmapped;
		return [
			{
				label: '1 · Analyse',
				value: data.scan ? formatBytes(data.scan.stats.bytes ?? 0) : '–',
				note: n ? `${formatNumber(n.blockerOpen)} Blocker offen` : 'noch nicht geprüft',
				pct: n ? pct(n.blocker - n.blockerOpen, n.blocker || 1) : 0,
				kind: n && n.blockerOpen > 0 ? 'stop' : n ? 'done' : '',
				href: links['/it/pruefbericht']
			},
			{
				label: '2 · Planung',
				value: `${f.mapped} von ${folders}`,
				note: 'Ordner mit Ziel',
				pct: pct(f.mapped, folders),
				kind: folders > 0 && f.unmapped === 0 ? 'done' : '',
				href: links['/it/mapping']
			},
			{
				label: '3 · Abstimmung',
				value: `${f.areasReleased} von ${f.areas}`,
				note: 'Bereiche freigegeben',
				pct: pct(f.areasReleased, f.areas),
				kind: f.areas > 0 && f.areasReleased === f.areas ? 'done' : '',
				href: links['/it/zustaendigkeiten']
			},
			{
				label: '4 · Umzug',
				value: `${f.teamsReady} von ${f.teams}`,
				note: 'Teams angelegt',
				pct: pct(f.teamsReady, f.teams),
				kind: f.teams > 0 && f.teamsReady === f.teams ? 'done' : '',
				href: links['/it/teams']
			},
			{
				label: '5 · Abschluss',
				value: f.rowsDone > 0 ? `${f.rowsDone} von ${f.mapped}` : '–',
				note: f.rowsDone > 0 ? 'Ordner umgezogen' : 'noch nicht begonnen',
				pct: pct(f.rowsDone, f.mapped),
				kind: f.mapped > 0 && f.rowsDone === f.mapped ? 'done' : '',
				href: links['/it/zustaendigkeiten']
			}
		];
	});

	type Area = (typeof data.areas)[number];
	const stepsDone = (a: Area) => a.steps.filter((s) => s.ok).length + (a.released ? 1 : 0);
	// Fünf Segmente: Schritte 1–4 und die Freigabe; das erste offene ist das aktuelle
	const segments = (a: Area) => {
		const done = [...a.steps.map((s) => s.ok), a.released];
		const first = done.indexOf(false);
		return done.map((ok, i) => (ok ? 'done' : i === first ? 'now' : ''));
	};
	const stand = (a: Area): { kind: ChipKind; label: string } => {
		if (a.released) return { kind: 'done', label: 'freigegeben' };
		if (a.owners === 0) return { kind: 'stop', label: 'niemand verantwortlich' };
		if (a.blockers > 0) return { kind: 'stop', label: `${formatNumber(a.blockers)} Blocker` };
		if (a.ownersReleased > 0)
			return { kind: 'wait', label: `${a.ownersReleased} von ${a.owners} freigegeben` };
		if (stepsDone(a) > 0) return { kind: 'work', label: 'in Abstimmung' };
		return { kind: 'open', label: 'nicht begonnen' };
	};
</script>

<svelte:head><title>Übersicht · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Übersicht</h1>
		<p class="lead">Stand des Umzugs von den Laufwerken nach Teams</p>
	</div>
	<div class="actions">
		{#if data.scan}
			<span class="muted small">Letzte Prüfung: {dateTime.format(data.scan.startedAt)}</span>
		{/if}
		<a class="btn btn-secondary" href={resolve('/it/pruefbericht')}>Zum Prüfbericht</a>
	</div>
</header>

<ScanProgress initial={data.status} />

{#if data.shared.length > 0}
	<div class="note warn" role="status">
		<strong>Ein Team oder Archiv gehört immer genau einem Bereich.</strong> Diese Ziele teilen sich
		noch mehrere Bereiche. Ordne sie im
		<a href={resolve('/it/mapping')}>Mapping</a> neu zu, oder lege die Bereiche zu einem gemeinsamen
		zusammen:
		<ul>
			{#each data.shared as t (t.kind + t.name)}
				<li>
					{t.kind === 'archive' ? 'Archiv' : 'Team'} „{t.name}“: {t.areas.join(', ')}
				</li>
			{/each}
		</ul>
	</div>
{/if}

{#if data.next}
	<NextStep
		title={data.next.title}
		text={data.next.text}
		href={links[data.next.path]}
		label={data.next.label}
	/>
{/if}

<section class="phases" aria-label="Ablauf">
	{#each phases as p (p.label)}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
		<a class="phase {p.kind}" href={p.href}>
			<span class="phase-label">{p.label}</span>
			<span class="phase-value">{p.value}</span>
			<span class="muted small">{p.note}</span>
			<span class="bar {p.kind}" role="img" aria-label="{p.pct} Prozent">
				<span style:width="{p.pct}%"></span>
			</span>
		</a>
	{/each}
</section>

<section class="card storage" aria-label="Speicher in SharePoint">
	<div class="card-head">
		<h2>Speicher in SharePoint</h2>
		<a href={resolve('/it/einstellungen')}>Einstellen</a>
	</div>
	{#if st.quotaBytes === null}
		<p class="muted">
			Das Kontingent ist noch nicht eingetragen. Ohne diese Angabe prüft fileshift vor dem Export
			nicht, ob der Platz reicht.
		</p>
	{:else if st.usedBytes === null || st.freeBytes === null}
		<p class="muted">
			Kontingent: {formatBytes(st.quotaBytes)}. Der belegte Speicher ist noch nicht bekannt{st.error
				? `: ${st.error}`
				: '; der Worker liest ihn einmal am Tag.'}
		</p>
	{:else}
		{@const usedPct = Math.min(100, Math.round((st.usedBytes / st.quotaBytes) * 100))}
		{@const after = st.freeBytes - st.plannedBytes}
		<p>
			<strong>{formatBytes(st.freeBytes)} frei</strong> von {formatBytes(st.quotaBytes)} ·
			{usedPct} % belegt
			{#if st.sample}
				<span class="muted small">
					· Stand {new Date(st.sample.date).toLocaleDateString('de-DE')}
					({st.sample.source === 'report' ? 'Bericht von Microsoft' : 'von Hand'})
				</span>
			{/if}
		</p>
		<span
			class="bar {usedPct >= 90 ? 'stop' : ''}"
			role="img"
			aria-label="{usedPct} Prozent belegt"
		>
			<span style:width="{usedPct}%"></span>
		</span>
		{#if st.history.length > 1 && st.historyFrom}
			<figure class="history">
				<svg
					viewBox="0 0 300 60"
					preserveAspectRatio="none"
					role="img"
					aria-label="Verlauf des belegten Speichers seit {new Date(
						st.historyFrom
					).toLocaleDateString('de-DE')}"
				>
					<line x1="0" y1="1" x2="300" y2="1" class="quota" />
					<polyline
						points={st.history
							.map((p) => `${(p.x * 300).toFixed(1)},${(59 - p.y * 58).toFixed(1)}`)
							.join(' ')}
					/>
				</svg>
				<figcaption class="muted small">
					Belegt seit {new Date(st.historyFrom).toLocaleDateString('de-DE')}; die Linie oben ist das
					Kontingent.
				</figcaption>
			</figure>
		{/if}
		{#if st.plannedAreas > 0}
			<p class="small">
				{st.plannedAreas === 1
					? 'Der Bereich, der noch nicht kopiert ist, braucht'
					: `Die ${st.plannedAreas} Bereiche, die noch nicht kopiert sind, brauchen zusammen`}
				etwa {formatBytes(st.plannedBytes)}.
				{#if st.reserveBytes !== null && after < st.reserveBytes}
					<strong class="bad">
						Das reicht nicht für alle: Es fehlen {formatBytes(st.reserveBytes - after)} bis zur Sicherheitsreserve.
					</strong>
				{:else}
					<span class="good">Danach bleiben {formatBytes(after)} frei.</span>
				{/if}
			</p>
		{/if}
		{#if st.error}<p class="err small">Bericht von Microsoft: {st.error}</p>{/if}
	{/if}
</section>

<section class="card flush">
	<div class="card-head pad">
		<h2>Bereiche</h2>
		<span class="muted small">{f.areasReleased} von {f.areas} freigegeben</span>
	</div>
	{#if data.areas.length === 0}
		<p class="muted pad">
			Noch kein Bereich. Übernimm einen <a href={links['/it/vorschlaege']}>Vorschlag</a> oder lege
			unter
			<a href={links['/it/zustaendigkeiten']}>Zuständigkeiten</a> einen Bereich an.
		</p>
	{:else}
		<div class="scroll">
			<table>
				<thead>
					<tr>
						<th>Bereich</th><th>Frist und Umzug</th><th>Schritte 1–5</th><th class="num">
							Blocker
						</th><th> Stand </th>
					</tr>
				</thead>
				<tbody>
					{#each data.areas as a (a.id)}
						{@const s = stand(a)}
						<tr>
							<td>
								<a href={resolve('/it/zustaendigkeiten/[id]', { id: a.id })}>
									<strong>{a.name}</strong>
								</a>
								<div class="muted small">
									{a.ownerNames.join(', ') || 'noch niemand'}{a.shared ? ' · gemeinsam' : ''}
								</div>
							</td>
							<td>
								<span class="due {dueText(a).kind}">{dueText(a).text}</span>
								<div class="muted small">
									Umzug: {formatDay(a.cutoverDate)}{a.phase !== 'preparation'
										? ` · ${MOVE_PHASE_LABEL[a.phase]}`
										: ''}
								</div>
							</td>
							<td>
								<span class="segs" role="img" aria-label="{stepsDone(a)} von 5 Schritten fertig">
									{#each segments(a) as seg, i (i)}<span class={seg}></span>{/each}
								</span>
								<div class="muted small">
									{stepsDone(a)} von 5 fertig{a.steps.find((x) => !x.ok)
										? ` · ${a.steps.find((x) => !x.ok)?.detail}`
										: ''}
								</div>
							</td>
							<td class="num" class:bad={a.blockers > 0}>{formatNumber(a.blockers)}</td>
							<td><Chip kind={s.kind} label={s.label} /></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</section>

<style>
	.due.overdue {
		color: var(--danger);
		font-weight: 600;
	}
	.due.soon {
		color: var(--warn);
		font-weight: 600;
	}
	.due.none {
		color: var(--text-muted);
	}
	.history {
		margin: 12px 0 0;
	}
	.history svg {
		display: block;
		width: 100%;
		height: 60px;
	}
	.history polyline {
		fill: none;
		stroke: var(--accent);
		stroke-width: 2;
		vector-effect: non-scaling-stroke;
	}
	.history .quota {
		stroke: var(--border-strong);
		stroke-width: 1;
		stroke-dasharray: 4 4;
		vector-effect: non-scaling-stroke;
	}
	.phases {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: 12px;
	}
	.phase {
		display: flex;
		flex-direction: column;
		gap: 6px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-top: 3px solid var(--accent);
		border-radius: var(--radius);
		padding: 14px 16px;
		color: var(--text);
		text-decoration: none;
	}
	.phase.stop {
		border-top-color: var(--danger);
	}
	.phase.done {
		border-top-color: var(--ok);
	}
	.phase:hover {
		border-color: var(--border-strong);
	}
	.phase-label {
		font-size: 12px;
		font-weight: 600;
		color: var(--text-muted);
	}
	.phase-value {
		font-size: 26px;
		font-weight: 700;
		line-height: 1.1;
	}
	.flush {
		padding: 0;
	}
	.pad {
		padding: 16px 20px;
		margin: 0;
	}
	.flush .card-head {
		border-bottom: 1px solid var(--border);
	}
	.flush td:first-child,
	.flush th:first-child {
		padding-left: 20px;
	}
	.flush td:last-child,
	.flush th:last-child {
		padding-right: 20px;
	}
	.segs {
		margin-bottom: 4px;
	}
</style>
