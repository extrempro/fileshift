<script lang="ts">
	/**
	 * Eingabefeld mit Echtzeitsuche in Entra. Ohne Auswahl wird der eingetippte Name
	 * abgeschickt (freier Eintrag); mit Auswahl zusätzlich die Kennung der Person.
	 * Ohne JavaScript bleibt es ein gewöhnliches Textfeld.
	 */
	import { resolve } from '$app/paths';
	import {
		hitCountText,
		initials,
		MIN_QUERY,
		type PersonHit,
		type PersonSearchResult
	} from '#lib/person-search.ts';

	let {
		id,
		label,
		name = 'person',
		value = '',
		required = true,
		invalid = false,
		describedby = undefined
	}: {
		id: string;
		label: string;
		name?: string;
		value?: string;
		required?: boolean;
		invalid?: boolean;
		describedby?: string;
	} = $props();

	// svelte-ignore state_referenced_locally
	let text = $state(value);
	let picked = $state<PersonHit | null>(null);
	let open = $state(false);
	let loading = $state(false);
	let failed = $state(false);
	let hits = $state<PersonHit[]>([]);
	let total = $state(0);
	let active = $state(-1);
	let root: HTMLDivElement;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let request: AbortController | undefined;

	const status = $derived(
		loading
			? 'Suche in Entra …'
			: failed
				? 'Die Suche ist gerade nicht möglich. Du kannst den Namen trotzdem abschicken.'
				: hitCountText(hits.length, total)
	);

	async function search(q: string) {
		request?.abort();
		request = new AbortController();
		try {
			const res = await fetch(`${resolve('/api/personen')}?q=${encodeURIComponent(q)}`, {
				signal: request.signal,
				headers: { Accept: 'application/json' }
			});
			if (!res.ok) throw new Error(String(res.status));
			const body = (await res.json()) as PersonSearchResult;
			hits = body.hits;
			total = body.total;
			failed = false;
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			hits = [];
			total = 0;
			failed = true;
		}
		active = hits.length > 0 ? 0 : -1;
		loading = false;
	}

	function onInput() {
		picked = null;
		clearTimeout(timer);
		const q = text.trim();
		if (q.length < MIN_QUERY) {
			request?.abort();
			open = false;
			loading = false;
			hits = [];
			return;
		}
		open = true;
		loading = true;
		timer = setTimeout(() => void search(q), 250);
	}

	function choose(hit: PersonHit) {
		picked = hit;
		text = hit.displayName;
		open = false;
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			if (open) {
				event.preventDefault();
				open = false;
			}
			return;
		}
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			if (!open && text.trim().length >= MIN_QUERY) {
				open = true;
				if (hits.length === 0 && !loading) onInput();
				event.preventDefault();
				return;
			}
			if (hits.length === 0) return;
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : -1;
			active = (active + step + hits.length) % hits.length;
			document.getElementById(`${id}-o${active}`)?.scrollIntoView({ block: 'nearest' });
			return;
		}
		// Enter wählt den markierten Treffer; ohne offene Liste schickt es das Formular ab
		if (event.key === 'Enter' && open && !loading && active >= 0 && hits[active]) {
			event.preventDefault();
			choose(hits[active]);
		}
	}

	function onFocusOut(event: FocusEvent) {
		if (!root.contains(event.relatedTarget as Node | null)) open = false;
	}

	$effect(() => () => {
		clearTimeout(timer);
		request?.abort();
	});
</script>

<div class="person-search" bind:this={root} onfocusout={onFocusOut}>
	<label for={id}>{label}</label>
	<input
		{id}
		type="text"
		{name}
		maxlength="100"
		{required}
		autocomplete="off"
		spellcheck="false"
		role="combobox"
		aria-expanded={open}
		aria-controls="{id}-list"
		aria-autocomplete="list"
		aria-activedescendant={open && active >= 0 ? `${id}-o${active}` : undefined}
		aria-invalid={invalid ? 'true' : undefined}
		aria-describedby={describedby}
		bind:value={text}
		oninput={onInput}
		onkeydown={onKeydown}
	/>
	{#if picked}<input type="hidden" name="entraId" value={picked.entraId} />{/if}

	<div class="popup" hidden={!open}>
		<ul id="{id}-list" role="listbox" aria-label="Treffer aus Entra">
			{#if open && !loading}
				{#each hits as hit, i (hit.entraId)}
					<!-- Bedienung über das Eingabefeld (Pfeiltasten, Enter); die Maus wählt per Klick -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<li
						id="{id}-o{i}"
						role="option"
						aria-selected={i === active}
						class:active={i === active}
						onmousedown={(e) => e.preventDefault()}
						onclick={() => choose(hit)}
						onmousemove={() => (active = i)}
					>
						<span class="circle" aria-hidden="true">{initials(hit.displayName)}</span>
						<span class="who">
							<strong>{hit.displayName}</strong>
							<span class="mail">
								{hit.mail}{hit.department ? ` · ${hit.department}` : ''}
							</span>
						</span>
					</li>
				{/each}
			{/if}
		</ul>
		<p class="status" role="status" aria-live="polite">
			{#if open}{status}{/if}
		</p>
		{#if open && !loading}
			<p class="keys" aria-hidden="true">
				<kbd>↑</kbd><kbd>↓</kbd> wählen · <kbd>Enter</kbd> übernehmen · <kbd>Esc</kbd> schließen
			</p>
		{/if}
	</div>
</div>

<style>
	.person-search {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	.popup {
		position: absolute;
		z-index: 20;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		min-width: 280px;
		background: var(--surface);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		box-shadow:
			0 12px 28px rgb(16 24 40 / 0.18),
			0 2px 6px rgb(16 24 40 / 0.1);
		overflow: hidden;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 4px;
		max-height: 320px;
		overflow-y: auto;
	}
	ul:empty {
		display: none;
	}
	li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
		border-radius: 8px;
		cursor: pointer;
	}
	li.active {
		background: var(--info-soft);
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.circle {
		flex: none;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		/* fester Ton: Weiß auf diesem Blau ist in beiden Darstellungen gut lesbar */
		background: #2457c5;
		color: #fff;
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.02em;
	}
	.who {
		display: flex;
		flex-direction: column;
		min-width: 0;
		line-height: 1.3;
	}
	.who strong,
	.mail {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.mail {
		color: var(--text-muted);
		font-size: 12px;
	}
	.status,
	.keys {
		margin: 0;
		padding: 8px 12px;
		font-size: 12px;
		color: var(--text-muted);
		border-top: 1px solid var(--border);
	}
	.status:empty {
		display: none;
	}
	ul:empty + .status {
		border-top: 0;
	}
	.keys {
		background: var(--bg);
	}
	kbd {
		font-family: inherit;
		font-size: 11px;
		border: 1px solid var(--border-strong);
		border-radius: 4px;
		padding: 0 4px;
		margin-right: 2px;
		background: var(--surface);
	}
</style>
