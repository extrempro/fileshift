<script lang="ts">
	import { ICONS, type IconName } from '#lib/icons.ts';
	// Schmuck neben einem Wort: für Vorleseprogramme ausgeblendet.
	let { name, size = 18 }: { name: IconName; size?: number } = $props();
</script>

<svg
	aria-hidden="true"
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.8"
	stroke-linecap="round"
	stroke-linejoin="round"
>
	<path d={ICONS[name]} />
</svg>

<style>
	svg {
		flex: none;
	}
</style>
