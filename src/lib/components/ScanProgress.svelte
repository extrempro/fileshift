<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { formatNumber } from '#lib/findings.ts';

	interface Status {
		state: 'idle' | 'queued' | 'running';
		startedAt: string | null;
		progress: {
			phase?: string;
			files?: number;
			folders?: number;
			done?: number;
			total?: number;
		} | null;
	}

	let { initial }: { initial: Status } = $props();
	// Der Stand wird hier weitergeführt; neue Daten der Seite ersetzen ihn.
	let polled = $state<Status | null>(null);
	const status = $derived(polled ?? initial);

	const STEPS = [
		['walk', 'Dateien und Ordner erfassen'],
		['excel', 'Excel-Arbeitsmappen prüfen'],
		['compare', 'Mit dem vorherigen Scan vergleichen'],
		['acl', 'Berechtigungen lesen'],
		['principals', 'Gruppen und Personen zuordnen']
	] as const;

	const stepIndex = $derived(STEPS.findIndex(([id]) => id === status.progress?.phase));
	const p = $derived(status.progress);

	$effect(() => {
		if (initial.state === 'idle') {
			polled = null;
			return;
		}
		let stopped = false;
		const timer = setInterval(async () => {
			try {
				const res = await fetch(resolve('/it/scan-status'), {
					headers: { Accept: 'application/json' }
				});
				if (!res.ok || stopped) return;
				const next = (await res.json()) as Status;
				if (next.state === 'idle') {
					clearInterval(timer);
					polled = null;
					await invalidateAll(); // Scan fertig: Seite mit den neuen Ergebnissen laden
				} else {
					polled = next;
				}
			} catch {
				// Netzfehler: beim nächsten Mal erneut versuchen
			}
		}, 3000);
		return () => {
			stopped = true;
			clearInterval(timer);
		};
	});
</script>

{#if status.state !== 'idle'}
	<section class="progress" aria-label="Fortschritt des Scans">
		<div role="status" aria-live="polite">
			{#if status.state === 'queued' || stepIndex < 0}
				<strong>Der Scan startet gleich …</strong>
			{:else}
				<strong>
					Scan läuft: Schritt {stepIndex + 1} von {STEPS.length} – {STEPS[stepIndex][1]}
				</strong>
				<span class="detail">
					{#if p?.phase === 'walk'}
						{formatNumber(p.files ?? 0)} Dateien in {formatNumber(p.folders ?? 0)} Ordnern erfasst
					{:else if p?.total}
						{formatNumber(p.done ?? 0)} von {formatNumber(p.total)}
					{/if}
				</span>
			{/if}
		</div>
		{#if status.state === 'running' && stepIndex >= 0}
			<ol aria-hidden="true">
				{#each STEPS as [id], i (id)}
					<li class:done={i < stepIndex} class:now={i === stepIndex}></li>
				{/each}
			</ol>
			{#if p?.total}
				<progress max={p.total} value={p.done ?? 0} aria-label="Fortschritt in diesem Schritt"
				></progress>
			{/if}
		{/if}
		<p class="hint">
			Die Anzeige aktualisiert sich von selbst. Du kannst die Seite verlassen, der Scan läuft
			weiter.
		</p>
	</section>
{/if}

<style>
	.progress {
		background: var(--accent-soft);
		border-radius: var(--radius);
		padding: 14px 16px;
		margin-bottom: 16px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.detail {
		display: block;
		font-size: 13px;
		color: var(--text-muted);
		margin-top: 2px;
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		gap: 6px;
	}
	li {
		flex: 1;
		height: 6px;
		border-radius: 3px;
		background: var(--border-strong);
	}
	li.done {
		background: var(--accent);
	}
	li.now {
		background: var(--warn);
	}
	progress {
		width: 100%;
		height: 8px;
		accent-color: var(--accent);
	}
	.hint {
		margin: 0;
		font-size: 12px;
		color: var(--text-muted);
	}
</style>
