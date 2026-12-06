<script lang="ts">
	// Die Leiste über den Reitern eines Bereichs: links, was der Bereich vorbereitet, rechts die
	// Phasen der Umzugs-Checkliste, darunter genau ein nächster Schritt.
	import type { AreaBar } from '#lib/area-bar.ts';
	import { barHref, phaseHref } from '#lib/area-links.ts';
	import { resolve } from '$app/paths';
	let { bar, id }: { bar: AreaBar; id: string } = $props();
	const left = $derived(bar.steps.filter((s) => s.half === 'area'));
	const right = $derived(bar.steps.filter((s) => s.half === 'it'));
	const stateText = {
		done: 'erledigt',
		now: 'jetzt dran',
		later: 'kommt noch',
		wait: 'wartet auf die Frist'
	};
	const href = $derived(barHref(id, bar.link));
	const doneCount = $derived(bar.steps.filter((s) => s.state === 'done').length);
</script>

<section class="area-bar" aria-label="Fortschritt des Bereichs">
	<p class="visually-hidden">{doneCount} von {bar.steps.length} Schritten erledigt.</p>
	<div class="halves">
		<div class="half">
			<p class="head">
				<span>Der Bereich bereitet vor</span><span class="muted">Verantwortliche</span>
			</p>
			<ol class="steps four">
				{#each left as s (s.key)}
					<li class={s.state} aria-current={s.state === 'now' ? 'step' : undefined}>
						<a href={resolve('/it/zustaendigkeiten/[id]', { id })}>
							<span class="line" aria-hidden="true"></span>
							<span class="step-name">
								<span class="dot" aria-hidden="true">
									{s.state === 'done' ? '✓' : ''}
								</span>{s.label}<span class="visually-hidden">: {stateText[s.state]}</span>
							</span>
						</a>
					</li>
				{/each}
			</ol>
		</div>
		<div class="half">
			<p class="head"><span>Die IT zieht um</span><span class="muted">IT</span></p>
			<ol class="steps five">
				{#each right as s (s.key)}
					<li class={s.state} aria-current={s.state === 'now' ? 'step' : undefined}>
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- phaseHref baut die Adresse mit resolve() -->
						<a href={phaseHref(id, s.key)}>
							<span class="line" aria-hidden="true"></span>
							<span class="step-name">
								<span class="dot" aria-hidden="true">
									{s.state === 'done' ? '✓' : ''}
								</span>{s.label}<span class="visually-hidden">: {stateText[s.state]}</span>
							</span>
						</a>
					</li>
				{/each}
			</ol>
		</div>
	</div>
	<div class="todo">
		<div>
			<span class="eyebrow">{bar.eyebrow}</span>
			<span class="todo-text">{bar.next}</span>
			{#if bar.detail}<span class="muted small">{bar.detail}</span>{/if}
		</div>
		{#if href && bar.linkLabel}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- barHref baut die Adresse mit resolve() -->
			<a class="btn" {href}>{bar.linkLabel}</a>
		{/if}
	</div>
</section>

<style>
	.area-bar {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		padding: 16px 20px;
		margin-bottom: 12px;
	}
	.halves {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
		gap: 18px;
	}
	.head {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		margin: 0 0 8px;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-muted);
	}
	.head .muted {
		font-weight: 400;
	}
	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 6px;
	}
	.four {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
	.five {
		grid-template-columns: repeat(5, minmax(0, 1fr));
	}
	.steps a {
		display: block;
		text-decoration: none;
		color: var(--text-muted);
		min-height: 24px;
	}
	.line {
		display: block;
		height: 8px;
		border-radius: 4px;
		background: var(--border);
	}
	.step-name {
		display: flex;
		gap: 6px;
		align-items: center;
		margin-top: 6px;
		font-size: 12px;
		line-height: 1.3;
	}
	.dot {
		flex: none;
		width: 14px;
		height: 14px;
		border-radius: 50%;
		border: 1.5px solid var(--border-strong);
		display: inline-grid;
		place-items: center;
		font-size: 9px;
	}
	.done .line {
		background: var(--ok);
	}
	.done .dot {
		background: var(--ok-soft);
		border-color: var(--ok);
		color: var(--ok);
	}
	.done a {
		color: var(--text);
	}
	.now .line {
		background: var(--accent);
	}
	.now .dot {
		background: var(--accent);
		border-color: var(--accent);
	}
	.now a {
		color: var(--text);
		font-weight: 600;
	}
	.wait .line {
		background: repeating-linear-gradient(90deg, var(--border-strong) 0 6px, transparent 6px 10px);
	}
	.todo {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		border-top: 1px solid var(--border);
		margin-top: 14px;
		padding-top: 12px;
	}
	.todo > div {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		flex: 1 1 360px;
	}
	.eyebrow {
		font-size: 12px;
		color: var(--text-muted);
	}
	.todo-text {
		font-weight: 500;
	}
</style>
