<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import NextStep from '#lib/components/NextStep.svelte';
	import StepGuide from '#lib/components/StepGuide.svelte';
	import { STEP_HELP, stepGuide, type AreaStep } from '#lib/area-help.ts';
	import { dueText, formatDay } from '#lib/move.ts';
	import { areaStateText, areaTabs, nextOpenArea, type MyArea } from '#lib/my-areas.ts';
	let { data, children } = $props();
	const id = $derived(data.area.id);
	// Mehrere Bereiche: Reiter mit Stand je Bereich; nach der Freigabe der Weg zum nächsten offenen
	const tabs = $derived(areaTabs(data.mine, id));
	const onward = $derived(data.released ? nextOpenArea(data.mine, id) : null);
	const tabNote = (a: MyArea, current: boolean) =>
		[
			areaStateText(a),
			current
				? 'hier bist du'
				: a.released
					? ''
					: a.due.kind === 'overdue'
						? 'Frist überschritten'
						: a.due.kind === 'soon'
							? `Frist bis ${formatDay(a.dueDate)}`
							: ''
		]
			.filter(Boolean)
			.join(' · ');
	const owners = $derived(data.area.people.filter((p) => p.role === 'owner'));
	const deputies = $derived(data.area.people.filter((p) => p.role === 'deputy'));

	// Der aktuelle Schritt wird über die Route erkannt: resolve() liefert beim Rendern
	// auf dem Server relative Adressen.
	const steps = $derived.by(() => {
		const routes = [
			{ route: '/bereich/[id]', href: resolve('/bereich/[id]', { id }) },
			{ route: '/bereich/[id]/dateien', href: resolve('/bereich/[id]/dateien', { id }) },
			{ route: '/bereich/[id]/zugriff', href: resolve('/bereich/[id]/zugriff', { id }) },
			{ route: '/bereich/[id]/sonderfaelle', href: resolve('/bereich/[id]/sonderfaelle', { id }) },
			{ route: '/bereich/[id]/freigeben', href: resolve('/bereich/[id]/freigeben', { id }) }
		];
		const done = [...data.steps.map((s) => s.ok), data.released];
		const first = done.indexOf(false);
		return routes.map((r, i) => ({
			...r,
			nr: (i + 1) as AreaStep,
			label: STEP_HELP[(i + 1) as AreaStep].label,
			state: done[i] ? 'done' : i === first ? 'now' : 'open',
			note:
				i < 4
					? data.steps[i].detail
					: data.released
						? 'freigegeben'
						: data.ready
							? 'jetzt möglich'
							: 'noch nicht möglich',
			here: page.route.id === r.route
		}));
	});
	const next = $derived(steps.find((s) => s.state === 'now'));
	const due = $derived(
		dueText({
			dueDate: data.move?.dueDate ?? null,
			dueFirst: data.move?.dueFirst ?? null,
			released: data.released
		})
	);
	const onIntro = $derived(page.route.id === '/bereich/[id]/ablauf');
	const onHelp = $derived(page.route.id === '/bereich/[id]/hilfe');
	// Die Führung: was auf dieser Seite zu tun ist und wohin es danach geht
	const here = $derived(steps.find((s) => s.here));
	const hrefs = $derived(
		Object.fromEntries(steps.map((s) => [s.nr, s.href])) as Record<AreaStep, string>
	);
	const guide = $derived(
		here
			? stepGuide({
					here: here.nr,
					steps: data.steps,
					released: data.released,
					locked: data.locked,
					canRelease: data.role === 'owner'
				})
			: null
	);
	const helpHref = $derived(
		resolve('/bereich/[id]/hilfe', { id }) + (here ? `?schritt=${here.nr}` : '')
	);
</script>

{#if tabs.tabs.length > 1}
	<nav aria-label="Deine Bereiche" class="mine">
		<span class="muted small lead">Deine Bereiche</span>
		<ul>
			{#each tabs.tabs as a (a.areaId)}
				{@const current = a.areaId === id}
				<li>
					<a
						href={resolve('/bereich/[id]', { id: a.areaId })}
						class:current
						aria-current={current ? 'true' : undefined}
					>
						<span class="name">{a.areaName}</span>
						<span class="state" class:ok={a.released} class:late={a.due.kind === 'overdue'}>
							{#if a.released}<Icon name="check" size={13} />{/if}
							{tabNote(a, current)}
						</span>
					</a>
				</li>
			{/each}
		</ul>
		<a class="all small" href={resolve('/bereich')}>
			{tabs.hidden > 0 ? `Alle ${data.mine.length} Bereiche` : 'Übersicht'}
		</a>
	</nav>
{/if}

<div class="areahead">
	<div>
		<p class="muted small">
			Dein Bereich · du bist {data.role === 'owner' ? 'verantwortlich' : 'Vertretung'}
		</p>
		<h1>{data.area.name}</h1>
		<p class="muted small">
			Verantwortlich: {owners.map((p) => p.displayName).join(', ') || 'noch niemand'}
			{#if deputies.length > 0}· Vertretung: {deputies.map((p) => p.displayName).join(', ')}{/if}
			{#if data.area.shared}· gemeinsamer Bereich: alle Verantwortlichen geben frei{/if}
		</p>
	</div>
	<div class="side">
		{#if data.move && (data.move.dueDate || data.move.cutoverDate)}
			<dl class="dates">
				{#if data.move.dueDate}
					<div class="due {due.kind}">
						<dt>Bitte freigeben</dt>
						<dd>{due.text.replace(/^Frist /, '')}</dd>
					</div>
				{/if}
				<div>
					<dt>Umzug</dt>
					<dd>{formatDay(data.move.cutoverDate)}</dd>
				</div>
			</dl>
		{/if}
		<a
			class="link"
			href={resolve('/bereich/[id]/ablauf', { id })}
			aria-current={onIntro ? 'page' : undefined}
		>
			<Icon name="bulb" size={16} /> So läuft der Umzug
		</a>
	</div>
</div>

{#if onward}
	<p class="note onward" role="status">
		<span>
			<strong>Dieser Bereich ist freigegeben.</strong> Als Nächstes: Bereich „{onward.areaName}“,
			{onward.next ? `Schritt ${onward.next.nr}: ${onward.next.label}` : 'noch offen'}
			({areaStateText(onward)}).
		</span>
		<a class="btn" href={resolve('/bereich/[id]', { id: onward.areaId })}>
			Zu „{onward.areaName}“
		</a>
	</p>
{/if}

<nav aria-label="Schritte" class="steps">
	<ol>
		{#each steps as s (s.nr)}
			<li>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
				<a href={s.href} class={s.state} aria-current={s.here ? 'step' : undefined}>
					<span class="track"></span>
					<span class="name">
						<span class="dot" aria-hidden="true">
							{#if s.state === 'done'}<Icon name="check" size={14} />{:else}{s.nr}{/if}
						</span>
						{s.label}
						<span class="visually-hidden">
							{s.state === 'done' ? '(fertig)' : s.state === 'now' ? '(als Nächstes)' : '(offen)'}
						</span>
					</span>
					<span class="note">{s.note}</span>
					{#if s.here}<span class="here">Du bist hier</span>{/if}
				</a>
			</li>
		{/each}
	</ol>
</nav>

{#if here?.nr === 1 || onIntro}
	<!-- Schritt 1 zeigt den Stand selbst im Kopf über der Liste; die Einführung führt selbst weiter -->
{:else if guide}
	<StepGuide {guide} {hrefs} />
{:else if next && !data.locked}
	<NextStep
		title="Schritt {next.nr}: {next.label}."
		text={next.note}
		href={next.href}
		label="Zum Schritt"
	/>
{/if}

<div class="page">
	{@render children()}
</div>

{#if guide && here}
	<nav class="stepnav" aria-label="Zum vorigen oder nächsten Schritt">
		<div>
			{#if guide.prev}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
				<a class="btn btn-secondary" href={hrefs[guide.prev]}>
					<span aria-hidden="true">←</span> Zurück zu Schritt {guide.prev}
				</a>
			{/if}
		</div>
		<div class="fwd">
			{#if guide.next}
				{#if !guide.nextPrimary}
					<span class="muted small">
						Hier ist noch etwas offen. Du kannst trotzdem weitergehen und später zurückkommen;
						freigeben geht erst, wenn die Schritte 1 bis 4 fertig sind.
					</span>
				{/if}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
				<a class="btn" class:btn-secondary={!guide.nextPrimary} href={hrefs[guide.next]}>
					Weiter mit Schritt {guide.next}: {STEP_HELP[guide.next].label}
					<Icon name="arrow" size={16} />
				</a>
			{/if}
		</div>
	</nav>
{/if}
{#if !onHelp}
	<p class="helpline muted small">
		Du kommst nicht weiter?
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
		<a href={helpHref}>IT um Hilfe bitten</a>
	</p>
{/if}

<style>
	.due.overdue dd {
		color: var(--danger);
		font-weight: 600;
	}
	.due.soon dd {
		color: var(--warn);
		font-weight: 600;
	}
	.areahead {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 32px;
		justify-content: space-between;
		align-items: flex-end;
		margin-bottom: 20px;
	}
	.areahead p {
		margin: 0;
	}
	h1 {
		margin: 2px 0 4px;
	}
	.side {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 28px;
		align-items: center;
	}
	.dates {
		display: flex;
		gap: 28px;
		margin: 0;
	}
	.dates dt {
		font-size: 12px;
		color: var(--text-muted);
	}
	.dates dd {
		margin: 0;
		font-weight: 600;
	}
	.mine {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
		margin: 0 0 18px;
		padding: 10px 12px;
		border-radius: var(--radius);
		background: var(--neutral-soft);
	}
	.mine ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		flex: 1 1 auto;
	}
	.mine li a {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 130px;
		padding: 6px 12px;
		border-radius: var(--radius);
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		text-decoration: none;
	}
	.mine li a:hover {
		border-color: var(--text);
	}
	.mine li a.current {
		border: 2px solid var(--accent);
		padding: 5px 11px;
	}
	.mine .name {
		font-weight: 600;
	}
	.mine .state {
		font-size: 12.5px;
		color: var(--text-muted);
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.mine .state.ok {
		color: var(--ok);
	}
	.mine .state.late {
		color: var(--danger);
	}
	.onward {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 16px;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 16px;
		max-width: none;
	}
	.steps ol {
		list-style: none;
		margin: 0 0 20px;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 8px;
	}
	.steps a {
		display: flex;
		flex-direction: column;
		gap: 8px;
		text-decoration: none;
		color: var(--text);
		border-radius: 8px;
		padding-bottom: 4px;
	}
	.track {
		display: block;
		height: 6px;
		border-radius: 3px;
		background: var(--border-strong);
	}
	.done .track {
		background: var(--ok);
	}
	.now .track {
		background: var(--accent);
	}
	.name {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13.5px;
		font-weight: 500;
	}
	a[aria-current='step'] .name {
		font-weight: 700;
	}
	a[aria-current='step'] {
		background: var(--surface);
		box-shadow: 0 0 0 1px var(--border-strong);
	}
	.here {
		margin-left: 32px;
		font-size: 11.5px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--accent);
	}
	.stepnav {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 24px;
		justify-content: space-between;
		align-items: center;
		border-top: 1px solid var(--border);
		padding-top: 16px;
		margin-bottom: 12px;
	}
	.fwd {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 16px;
		align-items: center;
		justify-content: flex-end;
		flex: 1 1 320px;
	}
	.fwd .muted {
		max-width: 46ch;
		text-align: right;
	}
	.helpline {
		margin: 0 0 20px;
	}
	.dot {
		display: inline-grid;
		place-items: center;
		width: 24px;
		height: 24px;
		flex: none;
		border-radius: 50%;
		font-size: 12px;
		font-weight: 600;
		border: 1px solid var(--border-strong);
		color: var(--text-muted);
		background: var(--surface);
	}
	.done .dot {
		background: var(--ok);
		border-color: var(--ok);
		color: var(--surface);
	}
	.now .dot {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	.steps .note {
		background: none;
		padding: 0 0 0 32px;
		font-size: 12.5px;
		color: var(--text-muted);
	}
	.page,
	:global(.next),
	:global(.guide) {
		margin-bottom: 20px;
	}
</style>
