<script lang="ts">
	let { size = 28 }: { size?: number } = $props();
</script>

<svg role="img" aria-label="fileshift" width={size} height={size} viewBox="0 0 32 32" fill="none">
	<rect width="32" height="32" rx="8" fill="#2457c5" />
	<rect x="6.5" y="6.5" width="12" height="15" rx="2.5" fill="#fff" opacity=".45" />
	<rect x="13.5" y="10.5" width="12" height="15" rx="2.5" fill="#fff" />
	<path
		d="M16.5 18h6M20 15.5l2.5 2.5-2.5 2.5"
		stroke="#2457c5"
		stroke-width="1.8"
		stroke-linecap="round"
		stroke-linejoin="round"
	/>
</svg>

<style>
	svg {
		flex: none;
	}
</style>
