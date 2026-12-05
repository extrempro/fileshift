<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import { formatDay } from '#lib/move.ts';
	import { STEPS_TOTAL, areaStateText } from '#lib/my-areas.ts';
	let { data } = $props();
	const roleLabel: Record<string, string> = { owner: 'verantwortlich', deputy: 'Vertretung' };
	const open = $derived(data.mine.filter((a) => !a.released).length);
</script>

<svelte:head><title>Deine Bereiche · fileshift</title></svelte:head>

<h1>Deine Bereiche</h1>
<p class="muted">
	Du bist für {data.mine.length} Bereiche zuständig.
	{#if open === 0}
		Alle sind freigegeben.
	{:else}
		In {open === 1 ? 'einem' : open} davon ist noch etwas zu tun; der mit der nächsten Frist steht vorn.
	{/if}
</p>
<ul>
	{#each data.mine as a (a.areaId)}
		<li class="card" class:done={a.released}>
			<div class="head">
				<h2>{a.areaName}</h2>
				<span class="muted small">{roleLabel[a.role] ?? a.role}</span>
			</div>
			<span class="bar" role="img" aria-label="{a.done} von {STEPS_TOTAL} Schritten erledigt">
				<span class:ok={a.released} style:width="{(a.done / STEPS_TOTAL) * 100}%"></span>
			</span>
			<p class="state" class:ok={a.released}>
				{#if a.released}<Icon name="check" size={15} />{/if}
				{a.next ? `${areaStateText(a)} · als Nächstes: ${a.next.label}` : areaStateText(a)}
			</p>
			<p class="small due {a.due.kind}">
				{#if a.released}
					{a.cutoverDate
						? `Umzug am ${formatDay(a.cutoverDate)}`
						: 'Der Tag des Umzugs steht noch nicht fest.'}
				{:else if a.due.kind === 'none'}
					Noch keine Frist
				{:else}
					{a.due.text}
				{/if}
			</p>
			<a
				class="btn"
				class:btn-secondary={a.released}
				href={resolve('/bereich/[id]', { id: a.areaId })}
			>
				{a.released ? 'Ansehen' : 'Weiterarbeiten'}<span class="visually-hidden">
					: {a.areaName}
				</span>
			</a>
		</li>
	{/each}
</ul>

<style>
	ul {
		list-style: none;
		padding: 0;
		margin: 16px 0 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 14px;
	}
	li {
		display: flex;
		flex-direction: column;
		gap: 8px;
		align-items: stretch;
	}
	.head {
		display: flex;
		flex-direction: column;
	}
	h2 {
		margin: 0;
		font-size: 18px;
		overflow-wrap: anywhere;
	}
	p {
		margin: 0;
	}
	.bar > span {
		background: var(--accent);
	}
	.bar > span.ok {
		background: var(--ok);
	}
	.state {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		align-items: center;
	}
	.state.ok {
		color: var(--ok);
		font-weight: 600;
	}
	.due {
		color: var(--text-muted);
	}
	.due.overdue {
		color: var(--danger);
		font-weight: 600;
	}
	.due.soon {
		color: var(--warn);
		font-weight: 600;
	}
	.btn {
		align-self: flex-start;
		margin-top: auto;
	}
</style>
