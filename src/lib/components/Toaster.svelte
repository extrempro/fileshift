<script lang="ts">
	// Eingeblendete Rückmeldungen nach einer Aktion, unten rechts.
	import { dismiss, toasts } from '#lib/toast.svelte.ts';
</script>

<div class="toaster">
	<!-- Zwei feste Bereiche, damit Screenreader jede neue Meldung vorlesen -->
	<div role="status" aria-live="polite">
		{#each toasts.filter((t) => t.kind === 'ok') as t (t.id)}
			<p class="toast ok">
				<span>{t.text}</span>
				<button type="button" onclick={() => dismiss(t.id)} aria-label="Meldung schließen">
					×
				</button>
			</p>
		{/each}
	</div>
	<div role="alert">
		{#each toasts.filter((t) => t.kind === 'bad') as t (t.id)}
			<p class="toast bad">
				<span>{t.text}</span>
				<button type="button" onclick={() => dismiss(t.id)} aria-label="Meldung schließen">
					×
				</button>
			</p>
		{/each}
	</div>
</div>

<style>
	.toaster {
		position: fixed;
		right: 16px;
		bottom: 16px;
		z-index: 50;
		display: flex;
		flex-direction: column;
		gap: 8px;
		width: min(420px, calc(100vw - 32px));
		pointer-events: none;
	}
	.toaster > div {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.toast {
		pointer-events: auto;
		margin: 0;
		display: flex;
		gap: 12px;
		align-items: flex-start;
		justify-content: space-between;
		padding: 12px 12px 12px 16px;
		border-radius: var(--radius);
		border: 1px solid var(--border-strong);
		border-left: 4px solid var(--ok);
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.22);
		font-weight: 500;
	}
	.toast.bad {
		border-left-color: var(--danger);
	}
	button {
		flex: none;
		width: 28px;
		height: 28px;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--text-muted);
		font-size: 20px;
		line-height: 1;
		cursor: pointer;
	}
	button:hover {
		background: var(--neutral-soft);
		color: var(--text);
	}
	@media (prefers-reduced-motion: no-preference) {
		.toast {
			animation: rise 0.18s ease-out;
		}
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}
</style>
