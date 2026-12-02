<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ThemeSwitch from '#lib/components/ThemeSwitch.svelte';
	let { data, children } = $props();

	// Nur fertige Bereiche erscheinen in der Navigation.
	const nav = [
		{ path: '/it', href: resolve('/it'), label: 'Übersicht' },
		{ path: '/it/pruefbericht', href: resolve('/it/pruefbericht'), label: 'Prüfbericht' },
		{ path: '/it/berechtigungen', href: resolve('/it/berechtigungen'), label: 'Berechtigungen' },
		{ path: '/it/vorschlaege', href: resolve('/it/vorschlaege'), label: 'Vorschläge' },
		{ path: '/it/mapping', href: resolve('/it/mapping'), label: 'Mapping' },
		{
			path: '/it/zustaendigkeiten',
			href: resolve('/it/zustaendigkeiten'),
			label: 'Zuständigkeiten'
		},
		{ path: '/it/wellen', href: resolve('/it/wellen'), label: 'Wellen' },
		{ path: '/it/teams', href: resolve('/it/teams'), label: 'Teams' },
		{ path: '/it/rueckfragen', href: resolve('/it/rueckfragen'), label: 'Rückfragen' },
		{ path: '/it/quellen', href: resolve('/it/quellen'), label: 'Quellen' },
		{ path: '/it/einstellungen', href: resolve('/it/einstellungen'), label: 'Einstellungen' }
	];

	// Unterseiten (z. B. ein einzelnes Mapping) gehören zum selben Menüpunkt. Verglichen
	// wird mit dem festen Pfad: resolve() liefert auf dem Server relative Adressen.
	const isCurrent = (path: string) =>
		page.url.pathname === path || (path !== '/it' && page.url.pathname.startsWith(path + '/'));
</script>

<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<div class="shell">
	<nav aria-label="Hauptnavigation">
		<div class="brand">fileshift</div>
		{#each nav as item (item.href)}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
			<a href={item.href} aria-current={isCurrent(item.path) ? 'page' : undefined}>
				{item.label}
				{#if item.label === 'Rückfragen' && data.openRequests > 0}
					<span class="count">{data.openRequests}<span class="visually-hidden"> offen</span></span>
				{/if}
			</a>
		{/each}
		<div class="foot">
			<div class="who">
				{data.user.displayName}<br /><span>{data.isAdmin ? 'IT-Verwaltung' : 'IT-Lesen'}</span>
			</div>
			<ThemeSwitch theme={data.theme} />
			<form method="POST" action="/abmelden">
				<button type="submit" class="logout">Abmelden</button>
			</form>
		</div>
	</nav>
	<main id="inhalt" tabindex="-1">
		{@render children()}
	</main>
</div>

<style>
	.skip {
		position: absolute;
		left: -9999px;
	}
	.skip:focus {
		left: 16px;
		top: 16px;
		z-index: 10;
		background: var(--surface);
		padding: 8px 12px;
	}
	.shell {
		min-height: 100vh;
		display: flex;
		flex-wrap: wrap;
	}
	nav {
		flex: 1 1 220px;
		max-width: 240px;
		background: var(--nav-bg);
		padding: 24px 16px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.brand {
		color: #fff;
		font-weight: 700;
		font-size: 16px;
		padding: 0 12px 20px;
	}
	nav a {
		display: block;
		padding: 9px 12px;
		border-radius: 8px;
		color: var(--nav-text);
		text-decoration: none;
		font-size: 14px;
	}
	nav a:hover,
	nav a[aria-current='page'] {
		background: var(--nav-active);
		color: #fff;
	}
	.count {
		float: right;
		border: 1px solid currentColor;
		color: #fff;
		border-radius: 999px;
		padding: 0 8px;
		font-size: 12px;
		line-height: 20px;
	}
	.foot {
		margin-top: auto;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px;
	}
	.who {
		color: #fff;
		font-size: 13px;
	}
	.who span {
		color: var(--nav-text);
		font-size: 12px;
	}
	.logout {
		width: 100%;
		min-height: 40px;
		border: 1px solid var(--border-strong);
		background: transparent;
		color: var(--nav-text);
		border-radius: 8px;
		font-family: inherit;
		cursor: pointer;
	}
	main {
		flex: 999 1 560px;
		min-width: 0;
		padding: 32px 40px;
	}
	@media (max-width: 700px) {
		nav {
			max-width: none;
		}
		main {
			padding: 24px 16px;
		}
	}
</style>
