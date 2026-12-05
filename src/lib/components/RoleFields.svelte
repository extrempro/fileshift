<script lang="ts">
	import {
		FOLDER_ROLES,
		FOLDER_ROLE_LABEL,
		FOLDER_ROLE_MEANING,
		type FolderRole
	} from '#lib/setup.ts';
	import type { MappingTarget } from '#lib/mapping.ts';
	// Rolle eines zugeordneten Ordners. Kein eigenes Formular: Die Felder gehören zum Formular
	// des Baums (`form`); der Knopf nennt Bereich und Zuordnung.
	let {
		areaId,
		mappingId,
		name,
		role,
		target,
		names,
		teamName,
		keep = '',
		form = undefined,
		locked = false,
		error = ''
	}: {
		areaId: string;
		mappingId: string;
		/** Name des Ordners */
		name: string;
		role: FolderRole;
		target: MappingTarget | null;
		/** Zulässige Namen aus dem Ordnernamen */
		names: { team: string; channel: string };
		/** Name des Teams des Bereichs, als Vorgabe für Kanäle */
		teamName: string;
		keep?: string;
		/** Kennung des Formulars, zu dem die Felder gehören, wenn sie außerhalb davon stehen */
		form?: string;
		/** Das Ziel ist schon angelegt: nichts mehr zu ändern */
		locked?: boolean;
		error?: string;
	} = $props();
	// svelte-ignore state_referenced_locally
	let chosen = $state<FolderRole>(role);
	const needsTeam = $derived(chosen !== 'inherit' && chosen !== 'share');
	const needsChannel = $derived(chosen === 'channel' || chosen === 'private');
</script>

<div class="role">
	<div class="fields">
		<label>
			Wird zu
			<select name="role-{mappingId}" {form} bind:value={chosen} disabled={locked}>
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
					name="team-{mappingId}"
					{form}
					maxlength="120"
					disabled={locked}
					value={chosen === 'archive'
						? target?.targetKind === 'archive'
							? target.teamName
							: `${names.team} Archiv`
						: target?.targetKind === 'team'
							? target.teamName
							: chosen === 'team'
								? names.team
								: teamName || names.team}
				/>
			</label>
		{/if}
		{#if needsChannel}
			<label class="grow">
				Name des Kanals
				<input
					type="text"
					name="channel-{mappingId}"
					{form}
					maxlength="50"
					disabled={locked}
					value={target?.channelName || names.channel}
				/>
			</label>
		{/if}
		{#if !locked}
			<button
				class="btn btn-secondary"
				type="submit"
				{form}
				formaction="?/rolle{keep}"
				name="rolle"
				value="{areaId}/{mappingId}"
			>
				Speichern<span class="visually-hidden">: {name}</span>
			</button>
		{/if}
	</div>
	<p class="muted small">
		{FOLDER_ROLE_MEANING[chosen]}
		{#if locked}Das Ziel ist schon angelegt; die Rolle lässt sich nicht mehr ändern.{/if}
	</p>
	{#if error}<p class="err" role="alert">{error}</p>{/if}
</div>

<style>
	.role {
		margin: 8px 0 4px;
	}
	.fields {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: flex-end;
	}
	.fields label {
		font-size: 13px;
		flex: 1 1 170px;
	}
	.grow {
		flex: 1 1 160px;
	}
	p.small {
		margin: 6px 0 0;
	}
	.err {
		margin: 6px 0 0;
		color: var(--danger);
		font-weight: 600;
	}
</style>
