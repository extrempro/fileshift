<script lang="ts">
	let { data } = $props();
	const roleLabel: Record<string, string> = { owner: 'verantwortlich', deputy: 'Vertretung' };
</script>

<svelte:head><title>Dein Bereich · fileshift</title></svelte:head>

<header>
	<div class="inner">
		<strong>Umzug in Teams</strong>
		<div class="right">
			<span>Angemeldet als <strong>{data.user.displayName}</strong></span>
			<form method="POST" action="/abmelden">
				<button class="btn btn-secondary" type="submit">Abmelden</button>
			</form>
		</div>
	</div>
</header>

<main class="inner">
	<h1>Deine Bereiche</h1>
	<ul>
		{#each data.areas as area (area.areaId)}
			<li class="card">
				<strong>{area.areaName}</strong> <span class="muted">· {roleLabel[area.role]}</span>
			</li>
		{/each}
	</ul>
	<p class="muted">Die Schritte für den Umzug folgen in einer späteren Version.</p>
</main>

<style>
	header {
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.inner {
		max-width: 1080px;
		margin: 0 auto;
		padding: 14px 24px;
	}
	header .inner {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: center;
		justify-content: space-between;
	}
	.right {
		display: flex;
		gap: 12px;
		align-items: center;
		flex-wrap: wrap;
	}
	main {
		padding-top: 32px;
	}
	ul {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
</style>
