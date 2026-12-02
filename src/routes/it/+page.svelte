<script lang="ts">
	let { data } = $props();
</script>

<svelte:head><title>Übersicht · fileshift</title></svelte:head>

<div class="head">
	<p class="muted">Stand der Bereiche, Rückfragen und Wellen</p>
	<h1>Übersicht</h1>
</div>

<div class="grid">
	<div class="card">
		<div class="muted">Quellen</div>
		<div class="num">{data.counts.sources}</div>
	</div>
	<div class="card">
		<div class="muted">Bereiche</div>
		<div class="num">{data.counts.areas}</div>
	</div>
	<div class="card">
		<div class="muted">Scans</div>
		<div class="num">{data.counts.scans}</div>
	</div>
</div>

{#if data.counts.scans === 0}
	<div class="card empty">
		<h2>Noch kein Scan</h2>
		<p class="muted">
			Sobald Quellen eingerichtet sind und der erste Scan gelaufen ist, erscheinen hier Kennzahlen,
			Bereiche und Wellen.
		</p>
	</div>
{/if}

<style>
	.head {
		margin-bottom: 24px;
	}
	.head p {
		margin: 0 0 4px;
		font-size: 13px;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 16px;
		margin-bottom: 24px;
	}
	.num {
		font-size: 30px;
		font-weight: 700;
		margin-top: 6px;
	}
	.empty p {
		margin: 8px 0 0;
	}
</style>
