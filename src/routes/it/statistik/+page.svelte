<script lang="ts">
	import PathLabel from '#lib/components/PathLabel.svelte';
	import { resolve } from '$app/paths';
	import { formatBytes, formatNumber } from '#lib/findings.ts';
	import { VOLUME_STATES, percent, polyline, trendPoints } from '#lib/stats.ts';
	let { data } = $props();
	const st = $derived(data.stats);
	const trend = $derived(data.trend);
	const bytes = (v: string | number) => formatBytes(Number(v));
	const share = (part: string | number, total: string | number) =>
		`${percent(Number(part), Number(total)).toLocaleString('de-DE')} %`;
	const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('de-DE');
	const W = 600;
	const H = 140;
	const assignedLine = $derived(
		polyline(
			trendPoints(
				trend,
				(s) => s.bytesAssigned,
				(s) => s.bytesTotal
			),
			W,
			H
		)
	);
	const doneLine = $derived(
		polyline(
			trendPoints(
				trend,
				(s) => s.bytesDone,
				(s) => s.bytesTotal
			),
			W,
			H
		)
	);
	const blockerLine = $derived(
		polyline(
			trendPoints(trend, (s) => s.blockersOpen),
			W,
			60
		)
	);
	const last = $derived(trend[trend.length - 1]);
	const stationMax = $derived(Math.max(1, ...(st?.stations.map((s) => s.count) ?? [])));
</script>

<svelte:head><title>Statistik · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Statistik</h1>
		<p class="lead">
			Der Stand des ganzen Projekts in Zahlen, gerechnet aus dem letzten Scan. Ausgewertet werden
			Ordner, Bereiche und Hindernisse, keine einzelnen Personen.
		</p>
	</div>
</header>

{#if !st}
	<p class="note">
		Es gibt noch keinen abgeschlossenen Scan. Starte zuerst die Prüfung im
		<a href={resolve('/it/pruefbericht')}>Prüfbericht</a>.
	</p>
{:else}
	<section class="card">
		<div class="card-head">
			<h2>Datenmenge nach Stand</h2>
			<span class="muted small">
				{bytes(st.total.bytes)} · {formatNumber(st.total.files)} Dateien
			</span>
		</div>
		<div
			class="volume"
			role="img"
			aria-label={VOLUME_STATES.map(
				(v) => `${v.label}: ${share(st.volume[v.key].bytes, st.total.bytes)}`
			).join(', ')}
		>
			{#each VOLUME_STATES as v (v.key)}
				{#if Number(st.volume[v.key].bytes) > 0}
					<span
						class="seg {v.key}"
						style:flex-grow={Math.max(Number(st.volume[v.key].bytes), Number(st.total.bytes) / 200)}
					></span>
				{/if}
			{/each}
		</div>
		<div class="table-wrap">
			<table>
				<thead>
					<tr>
						<th>Stand</th>
						<th class="num">Datenmenge</th>
						<th class="num">Anteil</th>
						<th class="num">Dateien</th>
					</tr>
				</thead>
				<tbody>
					{#each VOLUME_STATES as v (v.key)}
						<tr>
							<td>
								<span class="dot {v.key}" aria-hidden="true"></span>
								{v.label}
								<span class="muted small">· {v.meaning}</span>
							</td>
							<td class="num">{bytes(st.volume[v.key].bytes)}</td>
							<td class="num">{share(st.volume[v.key].bytes, st.total.bytes)}</td>
							<td class="num">{formatNumber(st.volume[v.key].files)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	<div class="tiles">
		<div class="tile">
			<span class="big">{share(st.assigned.bytes, st.total.bytes)}</span>
			<span class="muted small">der Datenmenge einem Bereich zugeordnet</span>
		</div>
		<div class="tile">
			<span class="big">{st.areas.done} von {st.areas.total}</span>
			<span class="muted small">Bereichen abgeschlossen · {st.areas.released} freigegeben</span>
		</div>
		<div class="tile">
			<span class="big">{formatNumber(st.blockers.open)}</span>
			<span class="muted small">offene Hindernisse</span>
		</div>
		<div class="tile">
			<span class="big">{st.areas.overdue}</span>
			<span class="muted small">
				{st.areas.overdue === 1 ? 'Frist' : 'Fristen'} überschritten ·
				<a href="{resolve('/it')}?zeige=overdue#bereiche">ansehen</a>
			</span>
		</div>
		<div class="tile">
			<span class="big">{st.openRequests}</span>
			<span class="muted small">
				offene {st.openRequests === 1 ? 'Rückfrage' : 'Rückfragen'} ·
				<a href={resolve('/it/rueckfragen')}>ansehen</a>
			</span>
		</div>
		<div class="tile">
			<span class="big">{formatNumber(st.openFolders)}</span>
			<span class="muted small">
				Ordner ohne Bereich ·
				<a href="{resolve('/it/einrichten')}?zeige=offen">ansehen</a>
			</span>
		</div>
	</div>

	<div class="two">
		<section class="card">
			<h2>Bereiche je Station</h2>
			{#if st.areas.total === 0}
				<p class="muted">Noch kein Bereich angelegt.</p>
			{:else}
				<ul class="bars">
					{#each st.stations as s (s.key)}
						<li title={s.meaning}>
							<span class="lab">{s.label}</span>
							<span class="track" aria-hidden="true">
								<span class:fin={s.key === 'finished'} style:width="{(s.count / stationMax) * 100}%"
								></span>
							</span>
							<span class="n">{s.count}</span>
						</li>
					{/each}
				</ul>
				<p class="muted small">
					Dieselben Wörter wie in der <a href="{resolve('/it')}#bereiche">Übersicht</a>.
				</p>
			{/if}
		</section>

		<section class="card">
			<h2>Was entsteht</h2>
			<div class="table-wrap">
				<table>
					<thead>
						<tr><th>Ziel</th><th class="num">Anzahl</th><th class="num">Datenmenge</th></tr>
					</thead>
					<tbody>
						<tr>
							<td>Teams</td>
							<td class="num">{st.targets.teams}</td>
							<td class="num" rowspan="3">{bytes(st.targets.team.bytes)}</td>
						</tr>
						<tr><td>Kanäle</td><td class="num">{st.targets.channels}</td></tr>
						<tr><td>Private Kanäle</td><td class="num">{st.targets.privateChannels}</td></tr>
						<tr>
							<td>Archive</td>
							<td class="num">{st.targets.archives}</td>
							<td class="num">{bytes(st.targets.archive.bytes)}</td>
						</tr>
						<tr>
							<td>Ordner für die neue Ablage</td>
							<td class="num">{st.targets.shareFolders}</td>
							<td class="num">{bytes(st.targets.share.bytes)}</td>
						</tr>
					</tbody>
				</table>
			</div>
			<p class="muted small">
				Gezählt wird, was zugeordnet ist, unabhängig davon, ob es in Microsoft 365 schon angelegt
				ist. Der Kanal „Allgemein“ jedes Teams zählt nicht mit.
			</p>
		</section>
	</div>

	<div class="two">
		<section class="card">
			<h2>Hindernisse</h2>
			<div class="table-wrap">
				<table>
					<tbody>
						<tr><td>offen</td><td class="num">{formatNumber(st.blockers.open)}</td></tr>
						<tr><td>behoben</td><td class="num">{formatNumber(st.blockers.fixed)}</td></tr>
						<tr>
							<td>als Ausnahme bestätigt</td>
							<td class="num">{formatNumber(st.blockers.exception)}</td>
						</tr>
						<tr>
							<td class="muted">Hinweise (kein Hindernis)</td>
							<td class="num muted">{formatNumber(st.warnings)}</td>
						</tr>
						<tr>
							<td class="muted">vom Umzug ausgeschlossen</td>
							<td class="num muted">{formatNumber(st.excluded)}</td>
						</tr>
					</tbody>
				</table>
			</div>
			{#if st.topRules.length > 0}
				<h3>Häufigste offene Hindernisse</h3>
				<ol class="rank">
					{#each st.topRules as r (r.rule)}
						<li><span>{r.label}</span><span class="n">{formatNumber(r.n)}</span></li>
					{/each}
				</ol>
			{/if}
			{#if st.topBlockerAreas.length > 0}
				<h3>Bereiche mit den meisten offenen Hindernissen</h3>
				<ol class="rank">
					{#each st.topBlockerAreas as a (a.id)}
						<li>
							<a href={resolve('/it/zustaendigkeiten/[id]', { id: a.id })}>{a.name}</a>
							<span class="n">{formatNumber(a.n)}</span>
						</li>
					{/each}
				</ol>
			{/if}
			<p class="small"><a href={resolve('/it/pruefbericht')}>Zum Prüfbericht</a></p>
		</section>

		<section class="card">
			<h2>Je Laufwerk</h2>
			<div class="table-wrap">
				<table>
					<thead>
						<tr>
							<th>Laufwerk</th>
							<th class="num">Größe</th>
							<th class="num">Dateien</th>
							<th class="num">zugeordnet</th>
						</tr>
					</thead>
					<tbody>
						{#each st.sources as s (s.id)}
							<tr>
								<td>{s.name}</td>
								<td class="num">{bytes(s.bytes)}</td>
								<td class="num">{formatNumber(s.files)}</td>
								<td class="num">{share(s.assignedBytes, s.bytes)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	</div>

	<div class="two">
		<section class="card">
			<h2>Größte Bereiche</h2>
			{#if st.largestAreas.length === 0}
				<p class="muted">Noch kein Bereich mit Ordnern.</p>
			{:else}
				<ol class="rank">
					{#each st.largestAreas as a (a.id)}
						<li>
							<a href={resolve('/it/zustaendigkeiten/[id]', { id: a.id })}>{a.name}</a>
							<span class="n">{bytes(a.bytes)} · {formatNumber(a.files)} Dateien</span>
						</li>
					{/each}
				</ol>
			{/if}
		</section>
		<section class="card">
			<h2>Größte Ordner ohne Bereich</h2>
			{#if st.largestOpen.length === 0}
				<p class="muted">Jeder Ordner gehört zu einem Bereich.</p>
			{:else}
				<ol class="rank">
					{#each st.largestOpen as f (f.source + f.path)}
						<li>
							<PathLabel path={f.path} sourceName={f.source} />
							<span class="n">{bytes(f.bytes)} · {formatNumber(f.files)} Dateien</span>
						</li>
					{/each}
				</ol>
				<p class="small">
					<a href="{resolve('/it/einrichten')}?zeige=offen">Bereiche einrichten</a>
				</p>
			{/if}
		</section>
	</div>

	<section class="card">
		<div class="card-head">
			<h2>Verlauf</h2>
			{#if trend.length > 0}
				<span class="muted small">seit {day(trend[0].day)} · ein Stand je Tag</span>
			{/if}
		</div>
		{#if trend.length < 2}
			<p class="muted">
				Der Verlauf beginnt heute: fileshift hält ab jetzt jeden Tag einen Stand fest. Ab morgen
				steht hier eine Kurve.
			</p>
		{:else}
			<figure>
				<svg
					viewBox="0 0 {W} {H}"
					preserveAspectRatio="none"
					role="img"
					aria-label="Anteil der zugeordneten und der umgezogenen Datenmenge seit {day(
						trend[0].day
					)}; zuletzt {share(last.bytesAssigned, last.bytesTotal)} zugeordnet und {share(
						last.bytesDone,
						last.bytesTotal
					)} umgezogen"
				>
					<line x1="0" y1="1" x2={W} y2="1" class="grid" />
					<line x1="0" y1={H / 2} x2={W} y2={H / 2} class="grid" />
					<line x1="0" y1={H - 1} x2={W} y2={H - 1} class="grid" />
					<polyline class="assigned" points={assignedLine} />
					<polyline class="done" points={doneLine} />
				</svg>
				<figcaption class="small">
					<span class="key">
						<span class="swatch assigned" aria-hidden="true"></span>zugeordnet:
						{share(last.bytesAssigned, last.bytesTotal)}
					</span>
					<span class="key">
						<span class="swatch done" aria-hidden="true"></span>umgezogen:
						{share(last.bytesDone, last.bytesTotal)}
					</span>
					<span class="muted">
						Die Linien oben, in der Mitte und unten stehen für 100, 50 und 0 %.
					</span>
				</figcaption>
			</figure>
			<figure>
				<svg
					viewBox="0 0 {W} 60"
					preserveAspectRatio="none"
					role="img"
					aria-label="Offene Hindernisse seit {day(trend[0].day)}; zuletzt {formatNumber(
						last.blockersOpen
					)}"
				>
					<line x1="0" y1="59" x2={W} y2="59" class="grid" />
					<polyline class="stop" points={blockerLine} />
				</svg>
				<figcaption class="small">
					<span class="key">
						<span class="swatch stop" aria-hidden="true"></span>offene Hindernisse:
						{formatNumber(last.blockersOpen)}
					</span>
				</figcaption>
			</figure>
		{/if}
		{#if trend.length > 0}
			<details>
				<summary>Verlauf als Tabelle</summary>
				<div class="table-wrap">
					<table>
						<thead>
							<tr>
								<th>Tag</th>
								<th class="num">zugeordnet</th>
								<th class="num">umgezogen</th>
								<th class="num">Bereiche abgeschlossen</th>
								<th class="num">offene Hindernisse</th>
							</tr>
						</thead>
						<tbody>
							{#each [...trend].reverse().slice(0, 60) as t (t.day)}
								<tr>
									<td>{day(t.day)}</td>
									<td class="num">{share(t.bytesAssigned, t.bytesTotal)}</td>
									<td class="num">{share(t.bytesDone, t.bytesTotal)}</td>
									<td class="num">{t.areasDone} von {t.areas}</td>
									<td class="num">{formatNumber(t.blockersOpen)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				{#if trend.length > 60}
					<p class="muted small">Die Tabelle zeigt die letzten 60 Tage.</p>
				{/if}
			</details>
		{/if}
	</section>
{/if}

<style>
	.card {
		margin-bottom: 16px;
	}
	.two {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
		gap: 16px;
		align-items: start;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
		gap: 12px;
		margin-bottom: 16px;
	}
	.tile {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.big {
		font-size: 24px;
		font-weight: 600;
		line-height: 1.2;
	}
	h3 {
		font-size: 14px;
		margin: 14px 0 6px;
	}
	.volume {
		display: flex;
		gap: 2px;
		height: 18px;
		border-radius: 6px;
		overflow: hidden;
		margin: 4px 0 12px;
	}
	.seg {
		flex-basis: 0;
		min-width: 3px;
	}
	.dot,
	.swatch {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 2px;
		margin-right: 6px;
	}
	.seg.done,
	.dot.done,
	.swatch.done {
		background: var(--ok);
	}
	.seg.moving,
	.dot.moving {
		background: var(--warn);
	}
	.seg.preparing,
	.dot.preparing,
	.swatch.assigned {
		background: var(--accent);
	}
	.seg.open,
	.dot.open {
		background: var(--border-strong);
	}
	.swatch.stop {
		background: var(--danger);
	}
	.bars,
	.rank {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.bars li {
		display: grid;
		grid-template-columns: minmax(120px, 1.2fr) minmax(60px, 1fr) 64px;
		gap: 10px;
		align-items: center;
		padding: 4px 0;
	}
	.track {
		display: block;
		height: 10px;
		border-radius: 3px;
		background: var(--neutral-soft);
		overflow: hidden;
	}
	.track > span {
		display: block;
		height: 100%;
		background: var(--accent);
	}
	.track > .fin {
		background: var(--ok);
	}
	.n {
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.rank li {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 5px 0;
		border-top: 1px solid var(--border);
	}
	.rank li:first-child {
		border-top: 0;
	}
	.rank .n {
		color: var(--text-muted);
		font-size: 13px;
	}
	.path {
		overflow-wrap: anywhere;
	}
	figure {
		margin: 0 0 14px;
	}
	svg {
		display: block;
		width: 100%;
		height: 140px;
	}
	figure + figure svg {
		height: 60px;
	}
	.grid {
		stroke: var(--border);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}
	polyline {
		fill: none;
		stroke-width: 2;
		vector-effect: non-scaling-stroke;
	}
	polyline.assigned {
		stroke: var(--accent);
	}
	polyline.done {
		stroke: var(--ok);
	}
	polyline.stop {
		stroke: var(--danger);
	}
	figcaption {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		margin-top: 6px;
	}
	.key {
		white-space: nowrap;
	}
	summary {
		cursor: pointer;
		font-weight: 600;
	}
</style>
