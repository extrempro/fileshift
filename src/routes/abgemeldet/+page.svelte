<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<svelte:head><title>Abgemeldet · fileshift</title></svelte:head>

<main class="center">
	<div class="card box">
		<h1>Du bist abgemeldet</h1>
		<a class="btn btn-secondary" href={resolve('/anmelden')} data-sveltekit-reload>
			Wieder anmelden
		</a>
	</div>
</main>

<style>
	.center {
		min-height: 100vh;
		display: grid;
		place-items: center;
		padding: 24px;
	}
	.box {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
