<script lang="ts">
	import { resolve } from '$app/paths';
	import Entry from '#lib/components/Entry.svelte';
</script>

<svelte:head><title>Kein Zugriff · fileshift</title></svelte:head>

<Entry>
	<h2>Für dich gibt es hier noch nichts zu tun</h2>
	<p>Du bist angemeldet, aber dir ist weder ein Bereich noch eine Aufgabe in der IT zugewiesen.</p>
	<p>Sollst du für einen Bereich zuständig sein, wende dich bitte an die IT.</p>
	<form method="POST" action={resolve('/abmelden')}>
		<button class="btn btn-secondary" type="submit">Abmelden</button>
	</form>
</Entry>
