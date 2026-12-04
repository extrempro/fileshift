<script lang="ts">
	import Icon from './Icon.svelte';
	import type { TeamsPreview } from '#lib/setup.ts';
	// „So sieht es in Teams aus“: Teams mit Kanälen, darunter Archive und die neue Ablage.
	let {
		preview,
		shareName = 'Ablage außerhalb von Teams',
		limit = 0
	}: {
		preview: TeamsPreview;
		shareName?: string;
		/** Je Team höchstens so viele Kanäle zeigen, der Rest klappt auf (0 = alle) */
		limit?: number;
	} = $props();
	const empty = $derived(
		preview.teams.length === 0 && preview.archives.length === 0 && preview.share.length === 0
	);
</script>

{#snippet channelRow(c: TeamsPreview['teams'][number]['channels'][number])}
	<li>
		<span class="channel">
			Kanal {c.name}
			{#if c.private}<span class="tag">privat</span>{/if}
		</span>
		{#if c.folders.length > 0}
			<span class="from">
				{#each c.folders as f (f)}<span>← {f}</span>{/each}
			</span>
		{:else}
			<span class="from muted">bleibt zunächst leer</span>
		{/if}
	</li>
{/snippet}

{#if empty}
	<p class="muted">Noch ist kein Ordner zugeordnet.</p>
{:else}
	<ul class="tree" aria-label="So sieht es in Teams aus">
		{#each preview.teams as team (team.name)}
			{@const shown = limit > 0 && team.channels.length > limit + 1 ? limit : team.channels.length}
			<li>
				<span class="head"><Icon name="grid" size={16} /> Team „{team.name}“</span>
				<ul>
					{#each team.channels.slice(0, shown) as c (c.name)}
						{@render channelRow(c)}
					{/each}
				</ul>
				{#if shown < team.channels.length}
					<details class="more">
						<summary>und {team.channels.length - shown} weitere Kanäle</summary>
						<ul>
							{#each team.channels.slice(shown) as c (c.name)}
								{@render channelRow(c)}
							{/each}
						</ul>
					</details>
				{/if}
			</li>
		{/each}
		{#each preview.archives as a (a.name)}
			<li>
				<span class="head"><Icon name="drive" size={16} /> Archiv „{a.name}“</span>
				<ul>
					<li>
						<span class="channel">zum Nachschlagen, ohne Team</span>
						<span class="from">
							{#each a.folders as f (f)}<span>← {f}</span>{/each}
						</span>
					</li>
				</ul>
			</li>
		{/each}
		{#if preview.share.length > 0}
			<li>
				<span class="head"><Icon name="drive" size={16} /> {shareName}</span>
				<ul>
					<li>
						<span class="channel">nicht in Teams</span>
						<span class="from">
							{#each preview.share as f (f)}<span>← {f}</span>{/each}
						</span>
					</li>
				</ul>
			</li>
		{/if}
	</ul>
{/if}

<style>
	.tree,
	.tree ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.tree > li + li {
		margin-top: 12px;
	}
	.tree ul {
		margin: 4px 0 0 8px;
		border-left: 2px solid var(--border);
		padding-left: 14px;
	}
	.tree ul li {
		display: grid;
		grid-template-columns: minmax(140px, 1fr) minmax(0, 1.4fr);
		gap: 2px 16px;
		padding: 4px 0;
	}
	.more {
		margin: 4px 0 0 8px;
	}
	.more summary {
		cursor: pointer;
		color: var(--accent);
		font-weight: 600;
		padding: 4px 0;
	}
	.more ul {
		margin-left: 0;
	}
	.head {
		display: inline-flex;
		gap: 8px;
		align-items: center;
		font-weight: 600;
	}
	.channel {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
	.tag {
		font-size: 11.5px;
		font-weight: 600;
		padding: 1px 7px;
		border-radius: 999px;
		background: var(--warn-soft);
		color: var(--warn);
	}
	.from {
		display: flex;
		flex-direction: column;
		font-size: 13px;
		color: var(--text-muted);
		overflow-wrap: anywhere;
	}
	@media (max-width: 560px) {
		.tree ul li {
			grid-template-columns: 1fr;
		}
	}
</style>
