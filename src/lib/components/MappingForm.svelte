<script lang="ts">
	import LateReason from '#lib/components/LateReason.svelte';
	import { enhance } from '$app/forms';
	import { stay } from '#lib/forms.ts';
	import {
		CHANNEL_TYPE_LABEL,
		DEFAULT_CHANNEL,
		MAX_TARGET_PATH,
		TARGET_KIND_LABEL,
		longestTargetPath,
		targetPrefix,
		type ChannelType,
		type MappingTarget,
		type TargetKind
	} from '#lib/mapping.ts';

	interface Props {
		action: string;
		submitLabel: string;
		values: MappingTarget & { areaId: string | null };
		/** Der Umzug betroffener Bereiche hat begonnen: Speichern nur mit Häkchen und Grund */
		late?: { areas: string[]; reason: string; error: string } | null;
		errors?: Record<string, string>;
		areas: { id: string; name: string }[];
		/** Länge des längsten Pfads unterhalb des Quellordners, null wenn unbekannt */
		maxRel: number | null;
	}
	let { action, submitLabel, values, errors = {}, areas, maxRel, late = null }: Props = $props();

	// Startwerte aus den Props; danach gehören die Felder dem Formular.
	// svelte-ignore state_referenced_locally
	let targetKind = $state<TargetKind>(values.targetKind);
	// svelte-ignore state_referenced_locally
	let teamName = $state(values.teamName);
	// svelte-ignore state_referenced_locally
	let channelName = $state(values.channelName);
	// svelte-ignore state_referenced_locally
	let channelType = $state<ChannelType>(values.channelType);
	// svelte-ignore state_referenced_locally
	let targetFolder = $state(values.targetFolder);

	const target = $derived({ targetKind, teamName, channelName, channelType, targetFolder });
	const prefix = $derived(targetPrefix(target));
	const longest = $derived(longestTargetPath(target, maxRel));
	const tooLong = $derived(longest !== null && longest > MAX_TARGET_PATH);
	const kinds = Object.entries(TARGET_KIND_LABEL) as [TargetKind, string][];
	const types = Object.entries(CHANNEL_TYPE_LABEL) as [ChannelType, string][];
</script>

<form method="POST" {action} class="form" use:enhance={stay}>
	<fieldset>
		<legend>Wohin kommt der Ordner?</legend>
		<div class="radios">
			{#each kinds as [value, label] (value)}
				<label class="radio">
					<input type="radio" name="targetKind" {value} bind:group={targetKind} />
					{label}
				</label>
			{/each}
		</div>
	</fieldset>

	{#if targetKind !== 'nas'}
		<div class="grid">
			<label>
				{targetKind === 'team' ? 'Name des Teams' : 'Name der Archiv-Site'}
				<input
					type="text"
					name="teamName"
					maxlength="120"
					bind:value={teamName}
					aria-invalid={errors.teamName ? 'true' : undefined}
					aria-describedby={errors.teamName ? 'e-team' : undefined}
				/>
				{#if errors.teamName}<span class="err" id="e-team">{errors.teamName}</span>{/if}
			</label>
			{#if targetKind === 'team'}
				<label>
					Art des Kanals
					<select name="channelType" bind:value={channelType}>
						{#each types as [value, label] (value)}<option {value}>{label}</option>{/each}
					</select>
				</label>
				<label>
					Name des Kanals
					<input
						type="text"
						name="channelName"
						maxlength="50"
						placeholder={channelType === 'standard' ? DEFAULT_CHANNEL : ''}
						bind:value={channelName}
						aria-invalid={errors.channelName ? 'true' : undefined}
						aria-describedby={errors.channelName ? 'e-channel' : 'h-channel'}
					/>
					{#if errors.channelName}
						<span class="err" id="e-channel">{errors.channelName}</span>
					{:else}
						<span class="hint" id="h-channel">Leer lassen für „{DEFAULT_CHANNEL}“.</span>
					{/if}
				</label>
			{/if}
			<label>
				Zielordner (optional)
				<input
					type="text"
					name="targetFolder"
					maxlength="300"
					placeholder="z. B. Archiv/2024"
					bind:value={targetFolder}
					aria-invalid={errors.targetFolder ? 'true' : undefined}
					aria-describedby={errors.targetFolder ? 'e-folder' : 'h-folder'}
				/>
				{#if errors.targetFolder}
					<span class="err" id="e-folder">{errors.targetFolder}</span>
				{:else}
					<span class="hint" id="h-folder">
						Leer: Der Inhalt landet direkt im Kanal bzw. in der Bibliothek.
					</span>
				{/if}
			</label>
		</div>

		<div class="path" class:bad={tooLong} aria-live="polite">
			<div class="mono">{prefix}…</div>
			{#if longest === null}
				<p>Die Pfadlänge ist noch nicht bekannt. Sie wird beim nächsten Scan berechnet.</p>
			{:else}
				<p>
					<strong>Längster Zielpfad: {longest} von {MAX_TARGET_PATH} Zeichen.</strong>
					{#if tooLong}
						Das sind {longest - MAX_TARGET_PATH} zu viel. Kürze den Zielordner oder die Namen, oder lass
						die betroffenen Ordner im Bereich kürzen.
					{:else}
						Das passt.
					{/if}
				</p>
				<meter min="0" max={MAX_TARGET_PATH} value={Math.min(longest, MAX_TARGET_PATH)}>
					{longest} von {MAX_TARGET_PATH}
				</meter>
			{/if}
			<p class="hint">
				Die Adresse der Site ist geschätzt, bis das Team angelegt ist. Danach gilt die echte.
			</p>
		</div>
	{:else}
		<p class="hint">
			Der Ordner zieht nicht nach Teams. Er kommt als Ganzes in die neue Ablage außerhalb von Teams,
			in den Ordner seines Bereichs; das Verschieben läuft über „Neue Ablage – Schritt für Schritt“
			beim Bereich. Bei der Pfadlänge zählt er nicht mit.
		</p>
	{/if}

	<label class="narrow">
		Bereich
		<select
			name="areaId"
			value={values.areaId ?? ''}
			aria-describedby={errors.areaId ? 'e-area' : 'h-area'}
		>
			<option value="">(noch keinem Bereich zugeordnet)</option>
			{#each areas as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
		</select>
		{#if errors.areaId}
			<span class="err" id="e-area">{errors.areaId}</span>
		{:else}
			<span class="hint" id="h-area">
				Der Bereich bestimmt, wer für diesen Ordner entscheidet.
			</span>
		{/if}
	</label>

	{#if late}
		<LateReason
			areas={late.areas}
			reason={late.reason}
			error={late.error}
			label="Trotzdem speichern"
		/>
	{/if}
	<div><button class="btn" type="submit">{submitLabel}</button></div>
</form>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
	}
	legend,
	label {
		font-size: 12px;
		color: var(--text-muted);
	}
	.radios {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 20px;
		margin-top: 6px;
	}
	.radio {
		flex-direction: row;
		align-items: center;
		gap: 8px;
		font-size: 14px;
		color: var(--text);
		min-height: 32px;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 14px;
		align-items: start;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.narrow {
		max-width: 420px;
	}
	input[type='text'],
	select {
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
	.hint {
		color: var(--text-muted);
		font-size: 12.5px;
		margin: 0;
	}
	.path {
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 12px 14px;
	}
	.path.bad {
		border-color: var(--danger);
	}
	.path p {
		margin: 6px 0;
		font-size: 14px;
	}
	.path.bad strong {
		color: var(--danger);
	}
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 12.5px;
		word-break: break-all;
	}
	meter {
		width: 100%;
		max-width: 420px;
		height: 10px;
	}
</style>
