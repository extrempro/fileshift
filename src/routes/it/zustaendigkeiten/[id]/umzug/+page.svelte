<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import AreaTabs from '#lib/components/AreaTabs.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import { stay } from '#lib/forms.ts';
	import { MOVE_PHASE_LABEL, formatDay } from '#lib/move.ts';
	import type { TaskKind, TaskLink } from '#lib/move-checklist.ts';
	let { data, form } = $props();
	const id = $derived(data.area.id);
	const KIND: Record<TaskKind, { label: string; cls: string }> = {
		auto: { label: 'fileshift erkennt es', cls: 'k-auto' },
		date: { label: 'fileshift erkennt es', cls: 'k-auto' },
		confirm: { label: 'du bestätigst', cls: 'k-confirm' },
		phase: { label: 'Stand weiterschalten', cls: 'k-phase' },
		flow: { label: 'eigene Seite', cls: 'k-flow' }
	};
	const LINK_LABEL: Record<TaskLink, string> = {
		teams: 'Zu „Teams“',
		export: 'Liste herunterladen',
		exportDiff: 'Vergleich öffnen',
		lock: 'Schritt für Schritt öffnen',
		scan: 'Scan starten (Prüfbericht)',
		ablage: 'Schritt für Schritt öffnen',
		reports: 'Berichte öffnen',
		cleanup: 'Nacharbeit öffnen',
		check: 'Zu „Berichte“',
		purge: 'Schritt für Schritt öffnen'
	};
	const href = (link: TaskLink) => {
		switch (link) {
			case 'teams':
				return resolve('/it/teams');
			case 'export':
				return resolve('/it/zustaendigkeiten/[id]/export', { id });
			case 'exportDiff':
				return `${resolve('/it/zustaendigkeiten/[id]/export', { id })}#seit-export`;
			case 'lock':
				return resolve('/it/zustaendigkeiten/[id]/schreibschutz', { id });
			case 'scan':
				return resolve('/it/pruefbericht');
			case 'ablage':
				return resolve('/it/zustaendigkeiten/[id]/ablage', { id });
			case 'reports':
				return resolve('/it/zustaendigkeiten/[id]/berichte', { id });
			case 'cleanup':
				return `${resolve('/it/zustaendigkeiten/[id]/export', { id })}#nacharbeit`;
			case 'check':
				return `${resolve('/it/zustaendigkeiten/[id]/berichte', { id })}#gegenprobe`;
			case 'purge':
				return resolve('/it/zustaendigkeiten/[id]/loeschen', { id });
		}
	};
	const count = (tasks: { done: boolean }[]) =>
		`${tasks.filter((t) => t.done).length} von ${tasks.length}`;
	const ro = $derived(!data.isAdmin);
</script>

<svelte:head><title>Umzug {data.area.name} · fileshift</title></svelte:head>

<p class="back"><a href={resolve('/it')}>← Übersicht</a></p>
<div class="title">
	<h1>{data.area.name}</h1>
	<Chip kind="work" label={`Stand: ${MOVE_PHASE_LABEL[data.area.phase]}`} />
</div>
<AreaTabs {id} current="umzug" />

<p class="lead">
	Alles, was die IT nach der Freigabe tut. Was fileshift selbst erkennt, hakt es selbst ab; was in
	Migration Manager passiert, bestätigst du. Den Stand des Umzugs schaltest du mit den Aufgaben
	weiter. Die nächste Phase öffnet sich, wenn die vorige erledigt ist.
</p>
{#if !data.area.released && data.area.phase === 'preparation'}
	<p class="note warn" role="status">
		Der Bereich ist noch nicht freigegeben. Die Checkliste gilt ab der Freigabe; bis dahin kann sich
		die Zuordnung noch ändern, und erst danach steht fest, was nicht nötig ist.
	</p>
{/if}
{#if ro}
	<p class="note">Du kannst hier mitlesen. Die Aufgaben erledigt die IT-Verwaltung.</p>
{/if}

<ol class="phases">
	{#each data.phases as p, pi (p.key)}
		<li class="card phase {p.state}" aria-current={p.state === 'now' ? 'step' : undefined}>
			<div class="card-head">
				<h2>
					<span class="nr" aria-hidden="true">{p.state === 'done' ? '✓' : pi + 1}</span>
					{p.title}
				</h2>
				<span class="muted small">{count(p.tasks)}</span>
			</div>
			<p class="muted small when">{p.when}</p>
			{#if p.waitingUntil}
				<p class="note">
					Die alten Ordner bleiben bis {formatDay(p.waitingUntil)} schreibgeschützt stehen. Dann erinnert
					fileshift in der Übersicht.
				</p>
			{/if}
			{#if p.state !== 'later' || p.tasks.some((t) => t.done)}
				<ul class="tasks">
					{#each p.tasks as t (t.key)}
						<li class="task" class:done={t.done}>
							<div class="what">
								<span class="mark" class:on={t.done} class:todo={t.actionable} aria-hidden="true">
									{t.done ? '✓' : ''}
								</span>
								<div>
									<p class="name">
										{t.title}
										<span class="kind {KIND[t.kind].cls}">{KIND[t.kind].label}</span>
									</p>
									<p class="muted small">{t.text}</p>
									{#if t.done && t.doneNote}<p class="small ok-text">{t.doneNote}</p>{/if}
									{#if form?.taskError && form?.taskFor === t.key}
										<p class="err" role="alert">{form.taskError}</p>
									{/if}
								</div>
							</div>
							<div class="do">
								{#if t.done}
									<Chip kind="done" label="erledigt" />
									{#if t.kind === 'confirm' && t.confirmKey && !ro && data.area.phase !== 'done'}
										<form method="POST" action="?/zuruecknehmen" use:enhance={stay}>
											<input type="hidden" name="task" value={t.confirmKey} />
											<button class="btn btn-link small" type="submit">zurücknehmen</button>
										</form>
									{/if}
								{:else if t.blocked && p.state !== 'later'}
									<span class="muted small blocked">{t.blocked}</span>
								{:else if t.actionable}
									{#if t.kind === 'date' && !ro}
										<form method="POST" action="?/termin" class="inline" use:enhance={stay}>
											<label>
												Tag des Umzugs
												<input
													type="date"
													name="cutover"
													required
													value={form?.cutoverValue ?? ''}
													aria-invalid={form?.cutoverError ? 'true' : undefined}
												/>
											</label>
											<button class="btn" type="submit">Speichern</button>
											{#if form?.cutoverError}<p class="err" role="alert">
													{form.cutoverError}
												</p>{/if}
										</form>
									{:else if t.kind === 'confirm' && t.confirmKey && !ro}
										{#if t.link}
											<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- href() baut die Adresse mit resolve() -->
											<a class="btn btn-secondary" href={href(t.link)}>{LINK_LABEL[t.link]}</a>
										{/if}
										<form method="POST" action="?/bestaetigen" use:enhance={stay}>
											<input type="hidden" name="task" value={t.confirmKey} />
											<button class="btn" type="submit">Bestätigen</button>
										</form>
									{:else if t.kind === 'phase' && t.phase && !ro}
										<form method="POST" action="?/stand" use:enhance={stay}>
											<input type="hidden" name="phase" value={t.phase} />
											<button class="btn" type="submit">
												„{MOVE_PHASE_LABEL[t.phase]}“ beginnen
											</button>
										</form>
									{:else if t.link}
										<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- href() baut die Adresse mit resolve() -->
										<a class="btn btn-secondary" href={href(t.link)}>{LINK_LABEL[t.link]}</a>
									{/if}
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</li>
	{/each}
</ol>

<p class="muted small">
	Den Stand für Korrekturen von Hand ändern (etwa wenn der Umzug abgebrochen wird) geht im Reiter
	<a href={resolve('/it/zustaendigkeiten/[id]', { id })}>Bereich</a> unter „Frist und Umzug“.
</p>

<style>
	.title {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px;
	}
	.title h1 {
		margin: 0;
	}
	.phases {
		list-style: none;
		margin: 0 0 16px;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.phase h2 {
		margin: 0;
		font-size: 17px;
		display: flex;
		gap: 10px;
		align-items: center;
	}
	.nr {
		display: inline-grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		border: 1.5px solid var(--border-strong);
		font-size: 13px;
	}
	.phase.now {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.phase.now .nr {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	.phase.done .nr {
		background: var(--ok-soft);
		border-color: var(--ok);
		color: var(--ok);
	}
	.phase.later {
		opacity: 0.8;
	}
	.when {
		margin: 0 0 4px;
	}
	.tasks {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
	}
	.task {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 12px 16px;
		padding: 12px 0;
		border-top: 1px solid var(--border);
	}
	.what {
		display: flex;
		gap: 12px;
		flex: 1 1 380px;
		min-width: 0;
	}
	.what p {
		margin: 0 0 4px;
	}
	.name {
		font-weight: 500;
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}
	.mark {
		flex: none;
		width: 22px;
		height: 22px;
		border-radius: 6px;
		border: 1px solid var(--border-strong);
		display: inline-grid;
		place-items: center;
		font-size: 13px;
		margin-top: 1px;
	}
	.mark.todo {
		border: 2px solid var(--accent);
	}
	.mark.on {
		background: var(--ok-soft);
		border-color: var(--ok);
		color: var(--ok);
	}
	.kind {
		font-size: 11px;
		font-weight: 500;
		padding: 2px 8px;
		border-radius: 999px;
	}
	.k-auto {
		background: var(--neutral-soft);
		color: var(--text-muted);
	}
	.k-confirm {
		background: var(--warn-soft);
		color: var(--warn);
	}
	.k-phase {
		background: var(--accent-soft);
		color: var(--info-text);
	}
	.k-flow {
		background: var(--info-soft);
		color: var(--info-text);
		border: 1px dashed var(--info-border);
	}
	.do {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
		justify-content: flex-end;
	}
	.blocked {
		max-width: 240px;
		text-align: right;
	}
	.ok-text {
		color: var(--ok);
	}
	.btn-link {
		background: none;
		border: 0;
		color: var(--accent);
		text-decoration: underline;
		cursor: pointer;
		padding: 4px;
		min-height: 24px;
	}
</style>
