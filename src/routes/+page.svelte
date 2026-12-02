<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<svelte:head><title>fileshift</title></svelte:head>

<main class="center">
	<div class="card box">
		<h1>fileshift</h1>
		<p class="muted">Umzug der Laufwerke nach Teams. Melde dich mit deinem Microsoft-Konto an.</p>
		<a class="btn" href={resolve('/anmelden')} data-sveltekit-reload>Mit Microsoft anmelden</a>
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
		max-width: 420px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
