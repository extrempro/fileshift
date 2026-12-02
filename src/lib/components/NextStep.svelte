<script lang="ts">
	// Der rote Faden: genau ein Hinweis, was als Nächstes zu tun ist.
	let {
		title,
		text = '',
		href = '',
		label = ''
	}: { title: string; text?: string; href?: string; label?: string } = $props();
</script>

<section class="next" aria-label="Als Nächstes">
	<div>
		<span class="eyebrow">Als Nächstes</span>
		<strong>{title}</strong>
		{#if text}<span class="muted">{text}</span>{/if}
	</div>
	{#if href}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- die Seite übergibt eine mit resolve() gebaute Adresse -->
		<a class="link" {href}>{label}</a>
	{/if}
</section>
