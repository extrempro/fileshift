<script lang="ts">
	// Die acht Stationen eines Bereichs und darunter genau ein Hinweis, was als Nächstes zu tun ist.
	import type { AreaStatus } from '#lib/stations.ts';
	let { status, href = '' }: { status: AreaStatus; href?: string } = $props();
	const doneCount = $derived(status.stations.filter((s) => s.state === 'done').length);
	const stateText = { done: 'erledigt', now: 'jetzt dran', later: 'kommt noch' };
</script>

<section class="stations" aria-label="Stand des Bereichs">
	<p class="visually-hidden">
		{doneCount} von {status.stations.length} Stationen erledigt. Status: {status.word}.
	</p>
	<ol>
		{#each status.stations as s, i (s.key)}
			<li class={s.state} aria-current={s.state === 'now' ? 'step' : undefined}>
				<span class="dot" aria-hidden="true">{s.state === 'done' ? '✓' : i + 1}</span>
				<span class="name">
					{s.label}<span class="visually-hidden">: {stateText[s.state]}</span>
				</span>
			</li>
		{/each}
	</ol>
	<div class="todo">
		<div>
			<span class="eyebrow">
				{status.who === 'it'
					? 'Als Nächstes · du bist dran'
					: status.who === 'area'
						? 'Als Nächstes · der Bereich ist dran'
						: 'Fertig'}
			</span>
			<span>{status.next}</span>
		</div>
		{#if href && status.linkLabel}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- die Seite übergibt eine mit resolve() gebaute Adresse -->
			<a class="btn" {href}>{status.linkLabel}</a>
		{/if}
	</div>
</section>

<style>
	.stations {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		padding: 16px 20px;
	}
	ol {
		list-style: none;
		margin: 0 0 16px;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		gap: 0;
	}
	li {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		text-align: center;
		font-size: 12px;
		line-height: 1.3;
		color: var(--text-muted);
		padding: 0 4px;
	}
	/* Verbindungslinie zur vorigen Station */
	li + li::before {
		content: '';
		position: absolute;
		top: 13px;
		right: 50%;
		width: 100%;
		height: 2px;
		background: var(--border-strong);
	}
	li.done + li::before {
		background: var(--ok);
	}
	.dot {
		position: relative;
		z-index: 1;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		border: 2px solid var(--border-strong);
		background: var(--surface);
		font-weight: 700;
		font-size: 13px;
	}
	li.done .dot {
		border-color: var(--ok);
		background: var(--ok);
		color: var(--surface);
	}
	li.now {
		color: var(--text);
		font-weight: 600;
	}
	li.now .dot {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-text);
	}
	.todo {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 16px;
		align-items: center;
		justify-content: space-between;
		background: var(--info-soft);
		border: 1px solid var(--info-border);
		border-radius: var(--radius);
		padding: 12px 16px;
	}
	.todo > div {
		flex: 1 1 320px;
	}
	.eyebrow {
		display: block;
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--info-text);
		margin-bottom: 2px;
	}
	@media (max-width: 760px) {
		ol {
			grid-template-columns: 1fr;
			gap: 6px;
		}
		li {
			flex-direction: row;
			text-align: left;
			font-size: 14px;
		}
		li + li::before {
			display: none;
		}
	}
</style>
