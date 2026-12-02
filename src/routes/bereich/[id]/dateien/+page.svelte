<script lang="ts">
	import { resolve } from '$app/paths';
	import { AREA_RULES, formatNumber } from '#lib/findings.ts';
	let { data, form } = $props();
	const f = $derived(data.findings);
	const exportLink = (rule: string | null) =>
		resolve('/bereich/[id]/dateien/export', { id: data.area.id }) +
		(rule ? `?art=${encodeURIComponent(rule)}` : '');
	const date = (d: Date) => new Date(d).toLocaleDateString('de-DE');
	const helpFor = (rule: string) => data.help.filter((h) => h.rule === rule);
	const folderOf = (path: string) => {
		const i = path.lastIndexOf('/');
		return i < 0 ? '' : path.slice(0, i);
	};
	const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
</script>

<svelte:head><title>{data.area.name} · Dateien bereinigen · fileshift</title></svelte:head>

<h2>2. Dateien bereinigen</h2>
<p class="lead">
	Manche Dateien und Ordner können so nicht nach Teams umziehen. Hier steht, welche das sind und was
	du tun kannst. Du änderst sie wie gewohnt direkt auf dem Laufwerk; nach der nächsten Prüfung
	verschwinden sie aus dieser Liste.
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

	{#each f.groups as g (g.rule)}
		{@const t = AREA_RULES[g.rule]}
		<section class="card group">
			<div class="top">
				<h3>{t.title}</h3>
				<span class="tag" class:must={g.blocker}>
					{formatNumber(g.count)} · {g.blocker ? 'muss behoben werden' : 'Hinweis'}
				</span>
			</div>
			<p>{t.why}</p>
			<p><strong>So behebst du es:</strong> {t.how}</p>

			<div class="scroll">
				<table>
					<thead><tr><th>Ordner</th><th>Name</th><th>Hinweis</th></tr></thead>
					<tbody>
						{#each g.items as i (i.sourceName + '/' + i.path)}
							<tr>
								<td class="mono">{folderOf(i.path) || '(oberste Ebene)'}</td>
								<td class="mono">{nameOf(i.path)}</td>
								<td>{i.hint}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<p class="muted small">
				{#if g.count > g.items.length}
					Gezeigt sind die ersten {g.items.length} von {formatNumber(g.count)}. Alle stehen in der
					Liste.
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
				<form method="POST" action="?/hilfe" class="helpform">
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
						{formatNumber(f.later)} sehr große Dateien oder besondere Dateitypen. Was damit geschieht,
						entscheidest du in Schritt 4.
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
						{formatNumber(f.excluded)} Systemdateien und Verknüpfungen ziehen nicht mit um. Sie werden
						in Teams nicht gebraucht.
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
	h2 {
		margin: 0 0 6px;
	}
	h3 {
		margin: 0;
		font-size: 16px;
	}
	.lead {
		max-width: 72ch;
		margin: 0 0 16px;
	}
	.small {
		font-size: 13px;
	}
	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 20px;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 16px;
	}
	.summary p {
		margin: 0;
	}
	.bad {
		color: var(--danger);
	}
	.good {
		color: var(--ok);
	}
	.group {
		margin-bottom: 14px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		justify-content: space-between;
		align-items: center;
	}
	.tag {
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		padding: 3px 10px;
		font-size: 12.5px;
		white-space: nowrap;
	}
	.tag.must {
		border-color: var(--danger);
		color: var(--danger);
	}
	.group > p {
		margin: 8px 0;
		max-width: 80ch;
	}
	.scroll {
		overflow-x: auto;
		margin-top: 10px;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 13.5px;
		min-width: 560px;
	}
	th {
		text-align: left;
		padding: 6px 10px;
		font-size: 12px;
		color: var(--text-muted);
	}
	td {
		border-top: 1px solid var(--border);
		padding: 7px 10px;
		vertical-align: top;
	}
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 12.5px;
		word-break: break-all;
	}
	.wish {
		border-left: 3px solid var(--border-strong);
		padding: 2px 0 2px 12px;
		margin-top: 12px;
	}
	.label {
		font-size: 12px;
		color: var(--text-muted);
		margin: 0 0 2px;
	}
	.text {
		margin: 0 0 6px;
		white-space: pre-wrap;
		word-break: break-word;
	}
	summary {
		cursor: pointer;
		min-height: 40px;
		display: inline-flex;
		align-items: center;
		color: var(--accent);
		text-decoration: underline;
		font-size: 14px;
	}
	.helpform {
		display: flex;
		flex-direction: column;
		gap: 8px;
		max-width: 640px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-muted);
	}
	textarea {
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 8px 10px;
		font: inherit;
		font-size: 14px;
		background: var(--surface);
		color: var(--text);
		resize: vertical;
	}
	.err {
		color: var(--danger);
		font-size: 13px;
		margin: 0;
	}
	.also {
		margin: 8px 0 0;
		padding-left: 18px;
		line-height: 1.7;
	}
	.note {
		border-radius: 8px;
		padding: 10px 14px;
		margin: 0 0 16px;
	}
	.note.ok {
		background: var(--ok-soft);
		color: var(--ok);
	}
</style>
