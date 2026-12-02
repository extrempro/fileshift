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
