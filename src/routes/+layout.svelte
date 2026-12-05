<script lang="ts">
	import '../app.css';
	import { navigating } from '$app/state';
	import Toaster from '#lib/components/Toaster.svelte';
	let { children } = $props();
</script>

<!-- Zeigt, dass eine Seite lädt: Ein Klick im Menü darf nie so aussehen, als passiere nichts -->
<div class="loading" role="status" aria-live="polite">
	{#if navigating.to}
		<span class="bar" aria-hidden="true"></span>
		<span class="visually-hidden">Die Seite lädt …</span>
	{/if}
</div>

{@render children()}
<Toaster />

<style>
	.loading {
		position: fixed;
		inset: 0 0 auto 0;
		height: 3px;
		z-index: 60;
		pointer-events: none;
		overflow: hidden;
	}
	.bar {
		display: block;
		height: 100%;
		width: 40%;
		background: var(--accent);
		/* erst nach einem Moment, damit schnelle Seiten nicht flackern */
		opacity: 0;
		animation:
			appear 0s linear 0.15s forwards,
			slide 1.1s ease-in-out 0.15s infinite;
	}
	@keyframes appear {
		to {
			opacity: 1;
		}
	}
	@keyframes slide {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(250%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.bar {
			width: 100%;
			animation: appear 0s linear 0.15s forwards;
		}
	}
</style>
