<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import Chip from '#lib/components/Chip.svelte';
	import Why from '#lib/components/Why.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import FindingFolder from '#lib/components/FindingFolder.svelte';
	import MarkedName from '#lib/components/MarkedName.svelte';
	import { copyText } from '#lib/copy.ts';
	import { userPath } from '#lib/path-display.ts';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { AREA_RULES, formatNumber } from '#lib/findings.ts';
	let { data, form } = $props();
	const f = $derived(data.findings);
	const exportLink = (rule: string | null) =>
		resolve('/bereich/[id]/dateien/export', { id: data.area.id }) +
		(rule ? `?art=${encodeURIComponent(rule)}` : '');
	const date = (d: Date) => new Date(d).toLocaleDateString('de-DE');
	const helpFor = (rule: string) => data.help.filter((h) => h.rule === rule);
	// Ohne JavaScript gibt es keine Zwischenablage: Die Knöpfe zum Kopieren erscheinen erst danach
	let js = $state(false);
	onMount(() => {
		js = true;
	});
	const pathOf = (sourceName: string, folder: string) =>
		userPath(data.userPaths[sourceName], folder);
	const rc = $derived(data.recheck);
	const busy = $derived(rc.state !== 'idle');
	const time = (d: Date) =>
		new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
	const dateTime = (d: Date) => `${date(d)}, ${time(d)} Uhr`;

	// Solange die Nachprüfung läuft, den Stand von selbst nachladen
	$effect(() => {
		if (!busy) return;
		const timer = setInterval(() => void invalidateAll(), 5000);
		return () => clearInterval(timer);
	});
</script>

<svelte:head><title>{data.area.name} · Dateien bereinigen · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h2>2. Dateien bereinigen</h2>
		<p class="lead">
			Manche Dateien und Ordner können so nicht nach Teams umziehen. Hier steht, wo sie liegen und
			was am Namen stört. Du benennst sie auf dem Laufwerk um und wählst danach „Jetzt neu prüfen“.
		</p>
	</div>
</header>

<Why step={2} />

<p class="note warn rule">
	<strong>Bitte nur umbenennen, nichts verschieben.</strong> Was du verschiebst, zieht nicht mehr an den
	abgemachten Ort um. Lass auch die Ordner aus Schritt 1 selbst, wie sie heißen. Reicht Umbenennen nicht,
	hilft die IT: „IT um Hilfe bitten“.
</p>

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}

{#if !f}
	<section class="card">
		<p>Die Laufwerke wurden noch nicht geprüft. Schau später wieder vorbei.</p>
	</section>
{:else}
	<div class="summary">
		<p>
			{#if f.blockers > 0}
				<strong class="bad">
					{formatNumber(f.blockers)}
					{f.blockers === 1 ? 'Eintrag muss' : 'Einträge müssen'} vor dem Umzug behoben werden.
				</strong>
			{:else if f.groups.length > 0}
				<strong class="good">Nichts verhindert den Umzug.</strong> Die Hinweise unten sind freiwillig.
			{:else}
				<strong class="good">Alles in Ordnung. Hier ist nichts zu tun.</strong>
			{/if}
			{#if f.scanFinishedAt}
				<span class="muted">Stand: Prüfung vom {date(f.scanFinishedAt)}.</span>
			{/if}
		</p>
		{#if f.groups.length > 0}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- exportLink() baut mit resolve() -->
			<a class="btn btn-secondary" href={exportLink(null)} download>Ganze Liste herunterladen</a>
		{/if}
	</div>

	{#if f.groups.length > 0 || rc.lastAt || busy}
		<section class="card recheck" aria-live="polite">
			<div>
				<h3>Umbenannt? Lass neu prüfen</h3>
				<p class="muted small">
					Geprüft werden die Namen in euren Ordnern und ihre Länge, höchstens einmal pro Stunde.
					Alles andere prüft fileshift jede Nacht.
					{#if rc.lastAt}Zuletzt neu geprüft: {dateTime(rc.lastAt)}.{/if}
				</p>
				{#if rc.failed}
					<p class="err">
						Die letzte Prüfung hat nicht geklappt. Die IT sieht das und kümmert sich.
					</p>
				{/if}
			</div>
			{#if busy}
				<Chip
					kind="work"
					label={rc.state === 'queued' ? 'Prüfung startet gleich' : 'Prüfung läuft'}
				/>
			{:else if rc.scanPending}
				<Chip kind="wait" label="Alle Laufwerke werden gerade geprüft" />
			{:else if rc.nextAt}
				<Chip kind="wait" label={`wieder möglich ab ${time(rc.nextAt)} Uhr`} />
			{:else}
				<form method="POST" action="?/pruefen" use:enhance={stay}>
					<button class="btn btn-secondary" type="submit">
						<Icon name="refresh" size={16} /> Jetzt neu prüfen
					</button>
				</form>
			{/if}
		</section>
	{/if}

	{#if f.groups.length > 0}
		<p class="legend muted small">
			<span class="key"><span class="ico"><Icon name="folder" size={15} /></span> Ordner</span>
			<span class="key"><span class="ico file"><Icon name="file" size={15} /></span> Datei</span>
			<span class="key"><MarkedName name=":" rule="invalid_char" /> unerlaubtes Zeichen</span>
			<span class="key"><MarkedName name=" " /> Leerzeichen am Anfang oder Ende</span>
			<span class="key"><mark class="cut">gelb</mark> hier kürzen</span>
		</p>
		<p class="muted small tip">
			<strong>Empfehlung, kein Muss:</strong> Verwende in Namen möglichst wenige Leerzeichen oder lass
			sie weg, zum Beispiel „Berichte-2026“ statt „Berichte 2026“. In Links aus Teams wird jedes Leerzeichen
			zu „%20“; das macht Links lang und schwer lesbar.
		</p>
	{/if}

	{#each f.groups as g (g.rule)}
		{@const t = AREA_RULES[g.rule]}
		{@const fo = data.folders[g.rule]}
		<section class="card group">
			<div class="card-head">
				<h3>{t.title}</h3>
				<Chip
					kind={g.blocker ? 'stop' : 'open'}
					label={`${formatNumber(g.count)} · ${g.blocker ? 'muss behoben werden' : 'Hinweis'}`}
				/>
			</div>
			<p>{t.why}</p>
			{#if data.lengths[g.rule]}
				{@const lp = data.lengths[g.rule]!}
				{@const local = g.rule === 'local_path_length'}
				<p class="budget">
					{#if local}
						<strong>Am PC wird es ab {formatNumber(lp.limit)} Zeichen eng.</strong>
						{#if lp.prefix}
							Der Ordner auf dem PC braucht davon etwa {formatNumber(lp.prefix.max)}; für eure
							Ordner und den Dateinamen bleiben
							<strong>{formatNumber(lp.limit - lp.prefix.max)} Zeichen</strong>.
						{/if}
					{:else}
						<strong>Erlaubt sind {formatNumber(lp.limit)} Zeichen</strong> für den ganzen Weg am
						neuen Ort.
						{#if lp.prefix}
							{#if lp.prefix.min === lp.prefix.max}
								Der neue Ort in Teams braucht davon {lp.prefix.provisional
									? 'etwa '
									: ''}{formatNumber(lp.prefix.max)}; für eure Ordner und den Dateinamen bleiben
								<strong>{formatNumber(lp.limit - lp.prefix.max)} Zeichen</strong>.
							{:else}
								Der neue Ort in Teams braucht davon je nach Ziel {formatNumber(lp.prefix.min)} bis
								{formatNumber(lp.prefix.max)}; für eure Ordner und den Dateinamen bleiben
								<strong>
									{formatNumber(lp.limit - lp.prefix.max)} bis {formatNumber(
										lp.limit - lp.prefix.min
									)}
									Zeichen
								</strong>.
							{/if}
						{/if}
					{/if}
					{#if lp.prefix}
						Gezählt wird der Weg unterhalb des Ordners aus Schritt 1 bis zum Dateinamen, jedes
						Zeichen samt Leerzeichen und Schrägstrichen. An jedem Eintrag steht, wie viele er
						braucht.
					{/if}
				</p>
				<p>
					{#if local}
						<strong>Das musst du nicht beheben.</strong> Wenn ihr die Dateien oft am PC braucht, hilft
						Kürzen: Meist reicht es, wenige Ordner mit langen Namen umzubenennen. Ein kürzerer Ordnername
						hilft allen Dateien darunter.
					{:else}
						<strong>So behebst du es:</strong> Du musst nicht jede Datei anfassen. Meist reicht es,
						wenige Ordner mit langen Namen umzubenennen: Ein kürzerer Ordnername hilft allen Dateien
						darunter. Im schlimmsten Fall sind die Namen zusammen {formatNumber(lp.worst)} Zeichen zu
						lang.
					{/if}
				</p>
				{#if lp.groups.length > 0}
					<h4>Hier bringt Kürzen am meisten</h4>
					<p class="muted small order">
						Die Ordner bauen aufeinander auf: Benenne alle aus dieser Liste um.
					</p>
					<ol class="cuts">
						{#each lp.groups as c (c.sourceName + '/' + c.folder)}
							{@const above = c.parent ? c.parent.split('/') : []}
							{@const explorer = pathOf(c.sourceName, c.parent)}
							<li>
								<div class="tree">
									<div class="seg" style:--level="0">
										<span class="ico"><Icon name="drive" size={17} /></span>
										<span>Laufwerk „{c.sourceName}“</span>
									</div>
									{#each above as a, i (i)}
										<div class="seg" style:--level={Math.min(i + 1, 6)}>
											<span class="ico"><Icon name="folder" size={17} /></span>
											<MarkedName name={a} />
											<span class="len">{a.length}</span>
										</div>
									{/each}
									<div class="seg here" style:--level={Math.min(above.length + 1, 6)}>
										<span class="ico"><Icon name="folder" size={17} /></span>
										<mark class="cut"><MarkedName name={c.name} /></mark>
										<span class="len">{c.name.length} Zeichen · hier kürzen</span>
									</div>
								</div>
								<div class="what">
									<span>
										Namen um <strong>mindestens {formatNumber(c.cut)} Zeichen</strong> kürzen
									</span>
									{#if c.fixes > 0}
										<Chip
											kind="done"
											label={`behebt ${formatNumber(c.fixes)} ${c.fixes === 1 ? 'Eintrag' : 'Einträge'}`}
										/>
									{:else}
										<Chip kind="work" label="reicht zusammen mit den anderen" />
									{/if}
								</div>
								{#if c.suggestion}
									<div class="suggest">
										<span class="muted">Vorschlag:</span>
										<span class="new">{c.suggestion}</span>
										{#if js}
											<button
												type="button"
												class="linkbtn"
												onclick={() => copyText(c.suggestion, 'Der Name ist kopiert.')}
											>
												Namen kopieren<span class="visually-hidden">: {c.suggestion}</span>
											</button>
										{/if}
									</div>
								{/if}
								{#if explorer && js}
									<div>
										<button
											type="button"
											class="btn btn-secondary small-btn"
											onclick={() =>
												copyText(
													explorer,
													'Der Pfad ist kopiert. Füg ihn im Explorer in die Adresszeile ein.'
												)}
										>
											<Icon name="copy" size={15} /> Pfad kopieren
										</button>
										<span class="muted small upath">{explorer}</span>
									</div>
								{/if}
							</li>
						{/each}
					</ol>
				{/if}
				<p class="muted small">
					{#if lp.rest > 0}
						<strong>Was übrig bleibt:</strong>
						{formatNumber(lp.rest)}
						{lp.rest === 1 ? 'Eintrag braucht' : 'Einträge brauchen'} mehr als einen kürzeren Ordner.
						Kürze dort den Dateinamen oder mehrere Ordner auf dem Weg zur Datei; welche das sind, steht
						unten und in der Liste.
					{/if}
					{#if lp.truncated}
						Ausgewertet sind die ersten {formatNumber(lp.total)} Einträge. Nach dem Kürzen und einer neuen
						Prüfung folgen die nächsten.
					{/if}
					Nach dem Umbenennen finden Verknüpfungen den Ordner nicht mehr unter dem alten Namen. Sag deinem
					Team Bescheid.
					{#if !local}
						Kommst du nicht weiter, kann die IT manchmal den neuen Ort kürzer benennen: „IT um Hilfe
						bitten“.
					{/if}
				</p>
			{:else}
				<p><strong>So behebst du es:</strong> {t.how}</p>
			{/if}

			{#if fo}
				<h4>
					{fo.folderCount === 1 ? 'In diesem Ordner' : `In ${formatNumber(fo.folderCount)} Ordnern`}
				</h4>
				<div class="folders">
					{#each fo.folders as folder, n (folder.sourceId + '/' + folder.folder)}
						<FindingFolder
							areaId={data.area.id}
							rule={g.rule}
							{folder}
							open={fo.folders.length <= 3 || n === 0}
						/>
					{/each}
				</div>
			{/if}
			<p class="muted small after">
				{#if fo && fo.folderCount > fo.folders.length}
					Gezeigt sind die {fo.folders.length} Ordner mit den meisten Einträgen. Alle
					{formatNumber(fo.folderCount)} stehen in der Liste.
				{/if}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- exportLink() baut mit resolve() -->
				<a href={exportLink(g.rule)} download>Diese Liste herunterladen</a>
			</p>

			{#each helpFor(g.rule) as h (h.id)}
				<div class="wish">
					<p class="label">
						Deine Bitte um Hilfe vom {date(h.createdAt)} · {h.status === 'open'
							? 'die IT hat noch nicht geantwortet'
							: 'beantwortet'}
					</p>
					<p class="text">{h.text}</p>
					{#if h.answer}
						<p class="label">Antwort der IT</p>
						<p class="text">{h.answer}</p>
					{/if}
				</div>
			{/each}

			<details open={form?.helpFor === g.rule}>
				<summary>IT um Hilfe bitten<span class="visually-hidden">: {t.title}</span></summary>
				<form method="POST" action="?/hilfe" class="stack" use:enhance={stay} data-clear>
					<input type="hidden" name="rule" value={g.rule} />
					<label>
						Wobei brauchst du Hilfe?
						<textarea
							name="text"
							rows="3"
							maxlength="2000"
							required
							aria-invalid={form?.helpFor === g.rule ? 'true' : undefined}
							aria-describedby={form?.helpFor === g.rule ? `e-${g.rule}` : undefined}
							>{form?.helpFor === g.rule ? form.helpText : ''}</textarea
						>
					</label>
					{#if form?.helpFor === g.rule}
						<p class="err" id="e-{g.rule}" role="alert">{form.helpError}</p>
					{/if}
					<div><button class="btn btn-secondary" type="submit">An die IT senden</button></div>
				</form>
			</details>
		</section>
	{/each}

	{#if f.later + f.unreadable + f.excluded + f.exceptions > 0}
		<section class="card">
			<h3>Außerdem</h3>
			<ul class="also">
				{#if f.later > 0}
					<li>
						{formatNumber(f.later)} sehr große Dateien oder besondere Dateitypen. Sie gehen nicht verloren:
						Was damit geschieht, entscheidest du in Schritt 4.
					</li>
				{/if}
				{#if f.unreadable > 0}
					<li>
						{formatNumber(f.unreadable)}
						{f.unreadable === 1 ? 'Eintrag konnte' : 'Einträge konnten'} nicht geprüft werden. Darum kümmert
						sich die IT.
					</li>
				{/if}
				{#if f.excluded > 0}
					<li>
						{formatNumber(f.excluded)} Hilfsdateien des Computers und Verknüpfungen ziehen nicht mit um.
						In Teams braucht sie niemand.
					</li>
				{/if}
				{#if f.exceptions > 0}
					<li>
						{formatNumber(f.exceptions)}
						{f.exceptions === 1 ? 'Eintrag hat' : 'Einträge hat'} die IT als Ausnahme anerkannt. Dort
						ist nichts zu tun.
					</li>
				{/if}
			</ul>
		</section>
	{/if}
{/if}

<style>
	.rule {
		margin-bottom: 16px;
		max-width: none;
	}
	.wish {
		border-left: 3px solid var(--border-strong);
		padding: 2px 0 2px 12px;
		margin-top: 12px;
	}
	.label {
		margin: 0 0 4px;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-muted);
	}
	.summary,
	.recheck {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 20px;
		align-items: center;
		justify-content: space-between;
	}
	.summary p,
	.recheck p,
	.recheck h3 {
		margin: 0;
	}
	.recheck p {
		margin-top: 4px;
		max-width: 70ch;
	}
	.recheck > div {
		flex: 1 1 320px;
	}
	.order {
		margin: 0 0 8px;
	}
	h4 {
		margin: 16px 0 4px;
		font-size: 14px;
	}
	.cuts {
		list-style: none;
		margin: 0 0 12px;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.cuts li {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.cuts li + li {
		border-top: 1px solid var(--border);
	}
	.tree {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.seg {
		display: flex;
		gap: 8px;
		align-items: flex-start;
		padding-left: calc(var(--level) * 18px);
		overflow-wrap: break-word;
		min-width: 0;
	}
	.seg .len {
		margin-left: auto;
		padding-left: 10px;
		font-size: 12.5px;
		color: var(--text-muted);
		white-space: nowrap;
	}
	.seg.here {
		font-weight: 600;
	}
	.ico {
		color: var(--warn);
		display: inline-flex;
		margin-top: 2px;
	}
	.ico.file {
		color: var(--accent);
	}
	mark.cut {
		background: var(--warn-soft, var(--info-soft));
		color: var(--text);
		padding: 1px 4px;
		border-radius: 3px;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		margin: 0 0 12px;
	}
	.key {
		display: inline-flex;
		gap: 5px;
		align-items: center;
		white-space: nowrap;
	}
	.key .ico {
		margin-top: 0;
	}
	.suggest {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
		align-items: baseline;
	}
	.new {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.small-btn {
		min-height: 32px;
		padding: 0 10px;
		font-size: 13px;
		gap: 6px;
	}
	.upath {
		margin-left: 8px;
		overflow-wrap: anywhere;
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
	.folders {
		border-bottom: 1px solid var(--border);
	}
	.after {
		margin-top: 8px;
	}
	.budget {
		padding: 8px 12px;
		border-radius: var(--radius);
		background: var(--info-soft);
	}
	.tip {
		margin: 0 0 12px;
		max-width: 80ch;
	}
	.what {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		align-items: center;
		justify-content: space-between;
	}
</style>
