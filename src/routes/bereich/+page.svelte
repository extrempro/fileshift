<script lang="ts">
	import { resolve } from '$app/paths';
	let { data } = $props();
	const roleLabel: Record<string, string> = { owner: 'verantwortlich', deputy: 'Vertretung' };
	const sorted = $derived(
		[...data.areas].sort((a, b) => a.areaName.localeCompare(b.areaName, 'de'))
	);
</script>

<svelte:head><title>Deine Bereiche · fileshift</title></svelte:head>

<h1>Deine Bereiche</h1>
<p class="muted">Du bist für mehrere Bereiche zuständig. Wähle, an welchem du arbeiten möchtest.</p>
<ul>
	{#each sorted as area (area.areaId)}
		<li class="card">
			<a href={resolve('/bereich/[id]', { id: area.areaId })}><strong>{area.areaName}</strong></a>
			<span class="muted">· {roleLabel[area.role]}</span>
		</li>
	{/each}
</ul>

<style>
	ul {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
</style>
