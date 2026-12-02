<script lang="ts">
	import Icon from './Icon.svelte';
	import { CHIP_ICON, type ChipKind } from '#lib/icons.ts';
	// Stand immer mit Farbe, Symbol und Wort.
	let { kind = 'open', label }: { kind?: ChipKind; label: string } = $props();
</script>

<span class="chip {kind}"><Icon name={CHIP_ICON[kind]} size={14} />{label}</span>
