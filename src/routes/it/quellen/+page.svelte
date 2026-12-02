<script lang="ts">
	let { data, form } = $props();
</script>

<svelte:head><title>Quellen · fileshift</title></svelte:head>

<div class="head">
	<p class="muted small">
		Freigaben der NAS. Aktive Quellen werden bei jedem Scan erfasst, pausierte ausgelassen. Alle
		sind nur lesend eingebunden.
	</p>
	<h1>Quellen</h1>
</div>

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
						<td>{s.active ? 'aktiv' : 'pausiert'}</td>
						<td class="right">
							{#if data.isAdmin}
								<form method="POST" action="?/aktiv">
									<input type="hidden" name="id" value={s.id} />
									<input type="hidden" name="aktiv" value={s.active ? '0' : '1'} />
									<button class="btn btn-secondary" type="submit">
										{s.active ? 'Pausieren' : 'Aktivieren'}
									</button>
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

{#if data.isAdmin}
	<section class="card">
		<h2>Quelle hinzufügen</h2>
		<p class="muted small">
			Die Freigabe muss vorher im Container eingehängt sein (siehe <code>
				docker-compose.nas.yml
			</code>), und zwar unter <code>{data.root}/</code>.
		</p>
		<form method="POST" action="?/anlegen" class="form">
			<label>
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
			<label>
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
			<label>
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
	.head {
		margin-bottom: 20px;
	}
	.head p {
		margin: 0 0 4px;
	}
	.small {
		font-size: 13px;
	}
	section {
		margin-bottom: 20px;
	}
	.scroll {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 14px;
		min-width: 680px;
	}
	th {
		text-align: left;
		padding: 8px 12px;
		font-size: 12px;
		color: var(--text-muted);
	}
	td {
		border-top: 1px solid var(--border);
		padding: 10px 12px;
		vertical-align: middle;
	}
	.right {
		text-align: right;
	}
	.mono,
	code {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 12.5px;
		word-break: break-all;
	}
	.form {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 14px;
		margin-top: 12px;
		align-items: start;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-muted);
	}
	input[type='text'] {
		min-height: 40px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 0 10px;
		font: inherit;
		font-size: 14px;
		background: var(--surface);
		color: var(--text);
	}
	.err {
		color: var(--danger);
		font-size: 13px;
	}
	.note {
		border-radius: 8px;
		padding: 10px 14px;
		margin: 0 0 16px;
	}
	.note.ok {
		background: var(--ok-soft);
		color: var(--ok);
	}
</style>
