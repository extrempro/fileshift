<script lang="ts">
	import { resolve } from '$app/paths';
	import Entry from '#lib/components/Entry.svelte';
</script>

<svelte:head><title>Abgemeldet · fileshift</title></svelte:head>

<Entry>
	<h2>Du bist abgemeldet</h2>
	<p>Deine Eingaben sind gespeichert. Du kannst jederzeit weitermachen.</p>
	<a class="btn" href={resolve('/anmelden')} data-sveltekit-reload>Wieder anmelden</a>
	<p class="fine">
		Bei Microsoft 365 bist du weiter angemeldet. An einem gemeinsam genutzten Rechner melde dich
		dort bitte ebenfalls ab.
	</p>
</Entry>
