<script lang="ts">
	import { resolve } from '$app/paths';
	let { data, form } = $props();
	const personView = resolve('/it/zustaendigkeiten') + '?sicht=person';
	const areaLink = (id: string) => resolve('/it/zustaendigkeiten/[id]', { id });
	const without = $derived(data.areas.filter((a) => a.missingOwner).length);
	const roleLabel = { owner: 'verantwortlich', deputy: 'Vertretung' };
</script>

<svelte:head><title>Zuständigkeiten · fileshift</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Zuständigkeiten</h1>
		<p class="lead">
			Ein Bereich fasst Ordner zusammen, für die dieselben Personen entscheiden. Verantwortliche
			geben frei, Vertretungen können alles vorbereiten.
		</p>
	</div>
</header>

{#if without > 0}
	<p class="note warn" role="status">
		{without}
		{without === 1 ? 'Bereich hat' : 'Bereiche haben'} noch keine verantwortliche Person.
	</p>
{/if}

<nav class="tabs" aria-label="Sicht">
	<a
		href={resolve('/it/zustaendigkeiten')}
		aria-current={data.view === 'area' ? 'page' : undefined}
	>
		Nach Bereich
	</a>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
	<a href={personView} aria-current={data.view === 'person' ? 'page' : undefined}> Nach Person </a>
</nav>

<section class="card">
	<div class="scroll">
		{#if data.view === 'area'}
			<table>
				<thead>
					<tr>
						<th>Bereich</th><th>Verantwortlich</th><th>Vertretung</th><th class="num">Ordner</th>
					</tr>
				</thead>
				<tbody>
					{#each data.areas as a (a.id)}
						{@const owners = a.people.filter((p) => p.role === 'owner')}
						{@const deputies = a.people.filter((p) => p.role === 'deputy')}
						<tr>
							<td>
								<a href={areaLink(a.id)}><strong>{a.name}</strong></a>
								{#if a.shared}<div class="muted small">gemeinsamer Bereich</div>{/if}
							</td>
							<td>
								{#each owners as p (p.accountId)}
									<div>{p.displayName}{p.enabled ? '' : ' (Konto deaktiviert)'}</div>
								{:else}
									<span class="flag">niemand</span>
								{/each}
							</td>
							<td>
								{#each deputies as p (p.accountId)}
									<div>{p.displayName}{p.enabled ? '' : ' (Konto deaktiviert)'}</div>
								{:else}
									<span class="muted">–</span>
								{/each}
							</td>
							<td class="num">{a.mappings}</td>
						</tr>
					{:else}
						<tr><td colspan="4" class="muted">Noch kein Bereich angelegt.</td></tr>
					{/each}
				</tbody>
			</table>
		{:else}
			<table>
				<thead><tr><th>Person</th><th>Bereiche</th></tr></thead>
				<tbody>
					{#each data.persons as p (p.accountId)}
						<tr>
							<td>
								<strong>{p.displayName}</strong>
								<div class="muted small">{p.userPrincipalName}</div>
							</td>
							<td>
								<ul>
									{#each p.roles as r (r.areaId)}
										<li>
											<a href={areaLink(r.areaId)}>{r.areaName}</a>
											<span class="muted">
												· {roleLabel[r.role]}{r.shared ? ' · gemeinsam' : ''}
											</span>
										</li>
									{/each}
								</ul>
							</td>
						</tr>
					{:else}
						<tr><td colspan="2" class="muted">Noch niemand zugewiesen.</td></tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</div>
</section>

{#if data.isAdmin}
	<section class="card">
		<h2>Bereich anlegen</h2>
		<form method="POST" action="?/anlegen" class="inline">
			<label class="grow">
				Name
				<input
					type="text"
					name="name"
					maxlength="80"
					required
					value={form?.values?.name ?? ''}
					aria-invalid={form?.error ? 'true' : undefined}
					aria-describedby={form?.error ? 'e-name' : undefined}
				/>
			</label>
			<label class="check">
				<input type="checkbox" name="shared" value="1" checked={form?.values?.shared ?? false} />
				Gemeinsamer Bereich (mehrere Verantwortliche, alle müssen freigeben)
			</label>
			<button class="btn" type="submit">Anlegen</button>
		</form>
		{#if form?.error}<p class="err" id="e-name" role="alert">{form.error}</p>{/if}
	</section>
{/if}

<style>
	ul {
		margin: 0;
		padding-left: 18px;
	}
</style>
