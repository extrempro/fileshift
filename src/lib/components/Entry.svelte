<script lang="ts">
	import type { Snippet } from 'svelte';
	import Logo from './Logo.svelte';
	// Rahmen für die Seiten vor der Anmeldung: links, worum es geht, rechts die Aktion.
	let { children }: { children: Snippet } = $props();
</script>

<main class="entry">
	<section class="about" aria-label="Worum es geht">
		<p class="brand"><Logo size={36} /> <span>fileshift</span></p>
		<h1>Eure Laufwerke ziehen nach Microsoft Teams um.</h1>
		<p class="claim">
			fileshift begleitet den Umzug: Es zeigt, was wohin kommt, und fragt die Bereiche, bevor etwas
			geschieht.
		</p>
		<ol>
			<li>
				<span class="nr" aria-hidden="true">1</span>
				<span><strong>Ansehen.</strong> Du siehst, wohin die Ordner deines Bereichs kommen.</span>
			</li>
			<li>
				<span class="nr" aria-hidden="true">2</span>
				<span>
					<strong>Entscheiden.</strong> In fünf Schritten klärst du, was mitkommt und wer Zugriff hat.
				</span>
			</li>
			<li>
				<span class="nr" aria-hidden="true">3</span>
				<span><strong>Freigeben.</strong> Erst danach bereitet die IT den Umzug vor.</span>
			</li>
		</ol>
		<p class="quiet">fileshift ändert und löscht nichts auf den Laufwerken.</p>
	</section>
	<section class="action">
		<div class="box">
			{@render children()}
		</div>
	</section>
</main>

<style>
	.entry {
		min-height: 100dvh;
		display: grid;
		grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
	}
	.about {
		background: var(--nav-bg);
		color: var(--nav-text);
		padding: clamp(28px, 6vw, 72px);
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 18px;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 0 0 12px;
		font-size: 20px;
		font-weight: 700;
		color: #fff;
	}
	h1 {
		margin: 0;
		font-size: clamp(26px, 3.2vw, 38px);
		line-height: 1.15;
		color: #fff;
		max-width: 16ch;
	}
	.claim {
		margin: 0;
		font-size: 17px;
		max-width: 44ch;
	}
	ol {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
		max-width: 46ch;
	}
	li {
		display: flex;
		gap: 12px;
		align-items: flex-start;
	}
	li strong {
		color: #fff;
	}
	.nr {
		flex: none;
		width: 26px;
		height: 26px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		border: 1.5px solid #5b6472;
		font-size: 13px;
		font-weight: 600;
		color: #fff;
	}
	.quiet {
		margin: 8px 0 0;
		font-size: 14px;
		color: #98a2b3;
	}
	.action {
		display: grid;
		place-items: center;
		padding: clamp(24px, 5vw, 56px);
		background: var(--bg);
	}
	.box {
		width: 100%;
		max-width: 420px;
		background: var(--surface);
		border: 1px solid var(--card-border, var(--border));
		border-radius: 14px;
		box-shadow: var(--card-shadow, none);
		padding: clamp(24px, 4vw, 36px);
	}
	.box :global(h2) {
		margin: 0 0 8px;
		font-size: 22px;
	}
	.box :global(p) {
		margin: 0 0 14px;
	}
	.box :global(.btn) {
		width: 100%;
		justify-content: center;
		padding-block: 12px;
		font-size: 16px;
	}
	.box :global(.fine) {
		margin: 16px 0 0;
		font-size: 13px;
		color: var(--text-muted);
	}
	@media (max-width: 820px) {
		.entry {
			grid-template-columns: 1fr;
			grid-template-rows: auto 1fr;
		}
		.action {
			place-items: start center;
		}
		.about {
			justify-content: flex-start;
		}
		ol,
		.quiet {
			display: none;
		}
	}
</style>
