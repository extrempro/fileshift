<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { formatDay } from '#lib/waves.ts';
	let { data, children } = $props();
	const others = $derived(data.areas.filter((a) => a.areaId !== data.area.id));
	const owners = $derived(data.area.people.filter((p) => p.role === 'owner'));
	const deputies = $derived(data.area.people.filter((p) => p.role === 'deputy'));
	// Nur fertige Schritte sind anklickbar. Der aktuelle Schritt wird über die Route
	// erkannt: resolve() liefert beim Rendern auf dem Server relative Adressen.
	const steps = $derived([
		{
			label: 'Struktur prüfen',
			route: '/bereich/[id]',
			href: resolve('/bereich/[id]', { id: data.area.id })
		},
		{
			label: 'Dateien bereinigen',
			route: '/bereich/[id]/dateien',
			href: resolve('/bereich/[id]/dateien', { id: data.area.id })
		},
		{
			label: 'Zugriff bestätigen',
			route: '/bereich/[id]/zugriff',
			href: resolve('/bereich/[id]/zugriff', { id: data.area.id })
		},
		{
			label: 'Alte Daten und Sonderfälle',
			route: '/bereich/[id]/sonderfaelle',
			href: resolve('/bereich/[id]/sonderfaelle', { id: data.area.id })
		},
		{
			label: 'Freigeben',
			route: '/bereich/[id]/freigeben',
			href: resolve('/bereich/[id]/freigeben', { id: data.area.id })
		}
	]);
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
	{#if data.wave}
		<dl class="dates">
			<div>
				<dt>Umzug</dt>
				<dd>{formatDay(data.wave.cutoverDate)}</dd>
			</div>
			<div>
				<dt>Freigabe bis</dt>
				<dd>{formatDay(data.wave.dueDate)}</dd>
			</div>
		</dl>
	{/if}
	{#if others.length > 0}
		<nav aria-label="Bereich wechseln" class="switch">
			<span class="muted small">Wechseln zu:</span>
			{#each others as o (o.areaId)}
				<a href={resolve('/bereich/[id]', { id: o.areaId })}>{o.areaName}</a>
			{/each}
		</nav>
	{/if}
</div>

<nav aria-label="Schritte" class="steps">
	<ol>
		{#each steps as step, i (step.label)}
			<li class:todo={!step.href}>
				{#if step.href}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
					<a href={step.href} aria-current={page.route.id === step.route ? 'step' : undefined}>
						<span class="nr">{i + 1}</span>
						{step.label}
					</a>
				{:else}
					<span><span class="nr">{i + 1}</span> {step.label} <em>(folgt)</em></span>
				{/if}
			</li>
		{/each}
	</ol>
</nav>

{#if data.locked}
	<p class="lock" role="status">
		{data.released
			? 'Dieser Bereich ist freigegeben.'
			: 'Für diesen Bereich liegt schon eine Freigabe vor; es fehlen noch weitere.'}
		Die Entscheidungen sind gesperrt. Zum Ändern nimmt eine verantwortliche Person die Freigabe unter
		„Freigeben“ zurück.
	</p>
{/if}

{@render children()}

<style>
	.dates {
		display: flex;
		gap: 20px;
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
	.lock {
		border: 1px solid var(--ok);
		color: var(--ok);
		border-radius: 8px;
		padding: 10px 14px;
		margin: 0 0 20px;
	}
	.areahead {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 24px;
		justify-content: space-between;
		align-items: end;
		margin-bottom: 16px;
	}
	.areahead p {
		margin: 0;
	}
	h1 {
		margin: 2px 0 4px;
	}
	.small {
		font-size: 13px;
	}
	.switch {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 12px;
		align-items: center;
		font-size: 14px;
	}
	.steps ol {
		list-style: none;
		margin: 0 0 24px;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.steps li > * {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 12px;
		border: 1px solid var(--border);
		border-radius: 8px;
		font-size: 14px;
		text-decoration: none;
		color: var(--text);
		min-height: 40px;
	}
	.steps li a[aria-current] {
		border-color: var(--border-strong);
		font-weight: 600;
		background: var(--surface);
	}
	.steps li.todo > * {
		color: var(--text-muted);
	}
	.steps em {
		font-style: normal;
		font-size: 12.5px;
	}
	.nr {
		display: inline-grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		border: 1px solid currentColor;
		font-size: 12px;
	}
</style>
