<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		FOLDER_ROLES,
		FOLDER_ROLE_LABEL,
		FOLDER_ROLE_MEANING,
		type FolderRole
	} from '#lib/setup.ts';
	import type { MappingTarget } from '#lib/mapping.ts';
	// Rolle eines Ordners im Bereich: Team, Kanal, privater Kanal, Ordner im Kanal, Archiv, neue Ablage.
	let {
		areaId,
		mappingId,
		path,
		role,
		target,
		teamName,
		locked = false,
		error = ''
	}: {
		areaId: string;
		mappingId: string;
		path: string;
		role: FolderRole;
		target: MappingTarget;
		/** Name des Teams des Bereichs, als Vorgabe für Kanäle */
		teamName: string;
		/** Das Ziel ist schon angelegt: nichts mehr zu ändern */
		locked?: boolean;
		error?: string;
	} = $props();
	// svelte-ignore state_referenced_locally
	let chosen = $state<FolderRole>(role);
	const needsTeam = $derived(chosen !== 'inherit' && chosen !== 'share');
	const needsChannel = $derived(chosen === 'channel' || chosen === 'private');
	const last = $derived(path.split('/').pop() ?? path);
</script>

<!-- Ohne Neuladen: Die Seite bleibt, wo sie ist, und der Bereich bleibt geöffnet -->
<form
	method="POST"
	action="?/rolle&bereich={areaId}"
	class="role"
	use:enhance={() =>
		({ update }) =>
			update({ reset: false })}
>
	<input type="hidden" name="areaId" value={areaId} />
	<input type="hidden" name="mappingId" value={mappingId} />
	<p class="path">{path}</p>
	<div class="fields">
		<label>
			Wird zu
			<select name="role" bind:value={chosen} disabled={locked}>
				{#each FOLDER_ROLES as r (r)}
					<option value={r}>
						{r === 'inherit' ? 'Ordner im Kanal (nichts Eigenes)' : FOLDER_ROLE_LABEL[r]}
					</option>
				{/each}
			</select>
		</label>
		{#if needsTeam}
			<label class="grow">
				{chosen === 'archive' ? 'Name des Archivs' : 'Name des Teams'}
				<input
					type="text"
					name="team"
					maxlength="120"
					required
					disabled={locked}
					value={chosen === 'archive' && target.targetKind !== 'archive'
						? `${last} Archiv`
						: target.teamName || teamName || last}
				/>
			</label>
		{/if}
		{#if needsChannel}
			<label class="grow">
				Name des Kanals
				<input
					type="text"
					name="channel"
					maxlength="50"
					required
					disabled={locked}
					value={target.channelName || last}
				/>
			</label>
		{/if}
		{#if !locked}
			<button class="btn btn-secondary" type="submit">Speichern</button>
			<button
				class="undo"
				type="submit"
				formaction="?/aufheben&bereich={areaId}"
				formnovalidate
				name="aufheben"
				value={mappingId}
			>
				Zuordnung aufheben<span class="visually-hidden">: {path}</span>
			</button>
		{/if}
	</div>
	<p class="muted small">
		{FOLDER_ROLE_MEANING[chosen]}
		{#if locked}Das Ziel ist schon angelegt; die Rolle lässt sich nicht mehr ändern.{/if}
	</p>
	{#if error}<p class="err" role="alert">{error}</p>{/if}
</form>

<style>
	.role {
		border-top: 1px solid var(--border);
		padding: 10px 0;
	}
	.path {
		margin: 0 0 6px;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.fields {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: flex-end;
	}
	.grow {
		flex: 1 1 160px;
	}
	.undo {
		min-height: 40px;
		border: 0;
		background: none;
		padding: 0 4px;
		color: var(--danger);
		font: inherit;
		font-weight: 600;
		text-decoration: underline;
		cursor: pointer;
	}
	p.small {
		margin: 6px 0 0;
	}
</style>
