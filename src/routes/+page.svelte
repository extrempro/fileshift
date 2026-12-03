<script lang="ts">
	import { resolve } from '$app/paths';
	import Entry from '#lib/components/Entry.svelte';
</script>

<svelte:head><title>Anmelden · fileshift</title></svelte:head>

<Entry>
	<h2>Anmelden</h2>
	<p>
		Melde dich mit deinem dienstlichen Microsoft-Konto an. Ein eigenes Kennwort für fileshift gibt
		es nicht.
	</p>
	<a class="btn" href={resolve('/anmelden')} data-sveltekit-reload>Mit Microsoft anmelden</a>
	<p class="fine">
		Nach der Anmeldung siehst du nur, wofür du zuständig bist: deinen Bereich oder, als IT, die
		Planung. Bist du schon bei Microsoft 365 angemeldet, geht es ohne weitere Eingabe weiter.
	</p>
</Entry>
