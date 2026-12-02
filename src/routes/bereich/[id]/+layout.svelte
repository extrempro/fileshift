<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import NextStep from '#lib/components/NextStep.svelte';
	import { STEP_HELP, type AreaStep } from '#lib/area-help.ts';
	import { formatDay } from '#lib/waves.ts';
	let { data, children } = $props();
	const id = $derived(data.area.id);
	const others = $derived(data.areas.filter((a) => a.areaId !== id));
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
	const onIntro = $derived(page.route.id === '/bereich/[id]/ablauf');
</script>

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
		{#if data.wave}
			<dl class="dates">
				<div>
					<dt>Freigabe bis</dt>
					<dd>{formatDay(data.wave.dueDate)}</dd>
				</div>
				<div>
					<dt>Umzug</dt>
					<dd>{formatDay(data.wave.cutoverDate)}</dd>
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

{#if others.length > 0}
	<nav aria-label="Bereich wechseln" class="switch">
		<span class="muted small">Wechseln zu:</span>
		{#each others as o (o.areaId)}
			<a href={resolve('/bereich/[id]', { id: o.areaId })}>{o.areaName}</a>
		{/each}
	</nav>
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
				</a>
			</li>
		{/each}
	</ol>
</nav>

{#if data.locked}
	<p class="note ok" role="status">
		{data.released
			? 'Dieser Bereich ist freigegeben.'
			: 'Für diesen Bereich liegt schon eine Freigabe vor; es fehlen noch weitere.'}
		Die Entscheidungen sind gesperrt. Zum Ändern nimmt eine verantwortliche Person die Freigabe unter
		„Freigeben“ zurück.
	</p>
{:else if next && !next.here && !onIntro}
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

<style>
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
	.switch {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 12px;
		align-items: center;
		margin-bottom: 16px;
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
	p.note {
		margin-bottom: 20px;
	}
</style>
