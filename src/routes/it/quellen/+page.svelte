<script lang="ts">
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import PageGuide from '#lib/components/PageGuide.svelte';
	import { resolve } from '$app/paths';
	import Chip from '#lib/components/Chip.svelte';
	let { data, form } = $props();
</script>

<svelte:head><title>Quellen · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Quellen</h1>
		<p class="lead">
			Freigaben der NAS. Aktive Quellen werden bei jedem Scan erfasst, pausierte ausgelassen. Alle
			sind nur lesend eingebunden.
		</p>
	</div>
</header>

<PageGuide page="quellen" href={resolve('/it/pruefbericht')} />

{#if form?.message}<p class="note ok" role="status">{form.message}</p>{/if}

<section class="card">
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th>Name</th><th>UNC-Pfad (Sicht des Migrations-Agenten)</th><th>
						Pfad im Container
					</th><th>Status</th><th><span class="visually-hidden">Aktion</span></th>
				</tr>
			</thead>
			<tbody>
				{#each data.sources as s (s.id)}
					<tr>
						<td><strong>{s.name}</strong></td>
						<td class="mono">{s.uncPath}</td>
						<td class="mono">{s.containerPath}</td>
						<td>
							{#if s.deleting}
								<Chip kind="work" label="wird gelöscht" />
							{:else}
								<Chip kind={s.active ? 'done' : 'open'} label={s.active ? 'aktiv' : 'pausiert'} />
							{/if}
						</td>
						<td class="right">
							{#if data.isAdmin && !s.deleting}
								<form method="POST" action="?/aktiv" class="row-actions" use:enhance={stay}>
									<input type="hidden" name="id" value={s.id} />
									<input type="hidden" name="aktiv" value={s.active ? '0' : '1'} />
									<button class="btn btn-secondary" type="submit">
										{s.active ? 'Pausieren' : 'Aktivieren'}
									</button>
									<a
										class="btn btn-quiet"
										href={resolve('/it/quellen/[id]/loeschen', { id: s.id })}
									>
										Löschen<span class="visually-hidden">: {s.name}</span>
									</a>
								</form>
							{/if}
						</td>
					</tr>
				{:else}
					<tr><td colspan="5" class="muted">Noch keine Quelle eingerichtet.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section class="card">
	<h2>Pfad für Nutzer</h2>
	<p class="muted small">
		So sehen die Nutzer das Laufwerk im Explorer, zum Beispiel <code>S:\</code> oder ein Netzwerkpfad.
		In der Bereichsansicht setzt „Pfad kopieren“ daraus den Pfad zum Ordner zusammen. Ohne Angabe gibt
		es den Knopf für dieses Laufwerk nicht. Haben Abteilungen dasselbe Laufwerk unter verschiedenen Buchstaben
		verbunden, nimm den Netzwerkpfad.
	</p>
	{#each data.sources as s (s.id)}
		{@const wrong = form?.userPathFor === s.id}
		<form method="POST" action="?/nutzerpfad" class="inline userpath" use:enhance={stay}>
			<input type="hidden" name="id" value={s.id} />
			<label class="grow">
				{s.name}
				<input
					type="text"
					name="userPath"
					maxlength="260"
					placeholder="S:\"
					value={wrong ? form?.userPathValue : (s.userPath ?? '')}
					disabled={!data.isAdmin}
					aria-invalid={wrong ? 'true' : undefined}
					aria-describedby={wrong ? `e-up-${s.id}` : undefined}
				/>
				{#if wrong}
					<span class="err" id="e-up-{s.id}" role="alert">{form?.userPathError}</span>
				{/if}
			</label>
			{#if data.isAdmin}
				<div>
					<button class="btn btn-secondary" type="submit">
						Speichern<span class="visually-hidden">: {s.name}</span>
					</button>
				</div>
			{/if}
		</form>
	{:else}
		<p class="muted">Noch keine Quelle eingerichtet.</p>
	{/each}
</section>

{#if data.isAdmin}
	<section class="card">
		<h2>Quelle hinzufügen</h2>
		<p class="muted small">
			Die Freigabe muss vorher im Container eingehängt sein (siehe <code>
				docker-compose.nas.yml
			</code>), und zwar unter <code>{data.root}/</code>.
		</p>
		<form method="POST" action="?/anlegen" class="inline" use:enhance={stay} data-clear>
			<label class="grow">
				Name
				<input
					type="text"
					name="name"
					maxlength="80"
					required
					value={form?.values?.name ?? ''}
					aria-describedby={form?.errors?.name ? 'e-name' : undefined}
				/>
				{#if form?.errors?.name}<span class="err" id="e-name">{form.errors.name}</span>{/if}
			</label>
			<label class="grow">
				UNC-Pfad
				<input
					type="text"
					name="uncPath"
					required
					placeholder="\\nas-a\abteilungen"
					value={form?.values?.uncPath ?? ''}
					aria-describedby={form?.errors?.uncPath ? 'e-unc' : undefined}
				/>
				{#if form?.errors?.uncPath}<span class="err" id="e-unc">{form.errors.uncPath}</span>{/if}
			</label>
			<label class="grow">
				Pfad im Container
				<input
					type="text"
					name="containerPath"
					required
					placeholder="{data.root}/quelle-1"
					value={form?.values?.containerPath ?? ''}
					aria-describedby={form?.errors?.containerPath ? 'e-path' : undefined}
				/>
				{#if form?.errors?.containerPath}<span class="err" id="e-path">
						{form.errors.containerPath}
					</span>{/if}
			</label>
			<div><button class="btn" type="submit">Quelle anlegen</button></div>
		</form>
	</section>
{/if}

<style>
	.userpath {
		margin-top: 10px;
		max-width: 560px;
	}
	.row-actions {
		display: flex;
		gap: 8px;
		justify-content: flex-end;
	}
	.mono,
	code {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 12.5px;
		word-break: break-all;
	}
</style>
