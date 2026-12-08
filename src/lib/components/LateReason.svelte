<script lang="ts">
	import { MAX_SKIP_REASON } from '#lib/move.ts';

	interface Props {
		/** Namen der Bereiche, deren Umzug schon begonnen hat */
		areas: string[];
		reason?: string;
		error?: string;
		/** Was das Häkchen bestätigt, z. B. „Trotzdem speichern“ */
		label: string;
	}
	let { areas, reason = '', error = '', label }: Props = $props();
</script>

<div class="late">
	<div role="alert">
		<p>
			<strong>
				Der Umzug von {areas.map((a) => `„${a}“`).join(', ')} hat schon begonnen.
			</strong>
			Die Änderung berührt die Freigabe: Der Bereich muss neu freigeben und kann bis dahin seine Entscheidungen
			wieder ändern. Das geht nur mit Grund; er steht im Verlauf.
		</p>
	</div>
	<label class="check">
		<input type="checkbox" name="spaet" value="1" />
		{label}
	</label>
	<label class="reason">
		Grund
		<input
			type="text"
			name="grund"
			maxlength={MAX_SKIP_REASON}
			value={reason}
			aria-invalid={error ? 'true' : undefined}
		/>
	</label>
	{#if error}<p class="err" role="alert">{error}</p>{/if}
</div>

<style>
	.late {
		display: flex;
		flex-direction: column;
		gap: 8px;
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 12px;
		margin: 8px 0;
	}
	.late p {
		margin: 0;
	}
	.check {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.reason {
		display: flex;
		flex-direction: column;
		gap: 4px;
		width: min(100%, 520px);
	}
	.reason input {
		width: 100%;
	}
</style>
