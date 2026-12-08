<script lang="ts">
	import PageGuide from '#lib/components/PageGuide.svelte';
	import { resolve } from '$app/paths';
	import Chip from '#lib/components/Chip.svelte';
	import { movePhaseChip } from '#lib/chips.ts';
	import { MOVE_PHASE_LABEL, type MovePhase } from '#lib/move.ts';
	let { data } = $props();
	const ready = $derived(data.rows.filter((r) => r.ready));
</script>

<svelte:head><title>Export für mehrere Bereiche · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Export für mehrere Bereiche</h1>
		<p class="lead">
			Eine gemeinsame Datei für Migration Manager, wenn an einem Tag mehrere Bereiche umziehen.
			Wählbar sind nur Bereiche, deren Export bereit ist. Die Datei für einen einzelnen Bereich und
			alles Weitere findest du beim Bereich.
		</p>
	</div>
</header>

<PageGuide page="export" href={resolve('/it')} />

<form method="GET" action={resolve('/it/export/csv')} data-sveltekit-reload class="card flush">
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th><span class="visually-hidden">Auswählen</span></th>
					<th>Bereich</th><th>Stand</th><th class="num">Ordner</th><th>Export</th>
				</tr>
			</thead>
			<tbody>
				{#each data.rows as r (r.id)}
					<tr>
						<td>
							<input
								type="checkbox"
								name="bereich"
								value={r.id}
								disabled={!r.ready}
								aria-label="{r.name} auswählen"
							/>
						</td>
						<td>
							<a href={resolve('/it/zustaendigkeiten/[id]', { id: r.id })}>
								<strong>{r.name}</strong>
							</a>
						</td>
						<td>
							<Chip
								kind={movePhaseChip(r.phase)}
								label={MOVE_PHASE_LABEL[r.phase as MovePhase] ?? r.phase}
							/>
						</td>
						<td class="num">{r.folders}</td>
						<td>
							{#if r.ready && r.exportedAt}
								<Chip kind="wait" label="schon exportiert" />
								<span class="muted small">
									am {new Date(r.exportedAt).toLocaleDateString('de-DE')}
								</span>
							{:else if r.ready}
								<Chip kind="done" label="bereit" />
							{:else}
								<span class="muted small">noch nicht: {r.reason || 'es ist noch etwas offen'}</span>
								·
								<a class="small" href={resolve('/it/zustaendigkeiten/[id]/export', { id: r.id })}>
									ansehen
								</a>
							{/if}
						</td>
					</tr>
				{:else}
					<tr><td colspan="5" class="muted">Noch kein Bereich angelegt.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
	<div class="pad">
		{#if data.rows.some((r) => r.ready && r.exportedAt)}
			<label class="check">
				<input type="checkbox" name="nochmal" value="1" />
				Auch Bereiche, die schon exportiert sind (ein zweites Mal hochgeladen ergibt doppelte Aufgaben;
				für Änderungen gibt es je Bereich die Zusatzliste)
			</label>
		{/if}
		{#if data.isAdmin}
			<button class="btn" type="submit" disabled={ready.length === 0}>
				Datei für die ausgewählten Bereiche herunterladen
			</button>
		{:else}
			<p class="muted small">
				Herunterladen kann nur die IT-Verwaltung: Dabei hält fileshift fest, was exportiert wurde.
			</p>
		{/if}
		{#if ready.length === 0}
			<span class="muted small">Noch ist kein Bereich bereit für den Export.</span>
		{/if}
	</div>
</form>

<style>
	.pad {
		padding: 14px 18px;
		display: flex;
		flex-wrap: wrap;
		gap: 10px 16px;
		align-items: center;
	}
</style>
