<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import Logo from '#lib/components/Logo.svelte';
	import ThemeSwitch from '#lib/components/ThemeSwitch.svelte';
	import type { IconName } from '#lib/icons.ts';
	let { data, children } = $props();

	interface Item {
		path: string;
		href: string;
		label: string;
		icon: IconName;
		count?: number;
		/** Weitere Pfade, bei denen der Punkt als aktuell gilt */
		also?: string[];
	}
	// Das Menü folgt dem Ablauf des Umzugs. Nur fertige Bereiche erscheinen darin.
	const groups: { label: string; items: Item[] }[] = $derived([
		{
			label: '1 · Analyse',
			items: [
				{
					path: '/it/pruefbericht',
					href: resolve('/it/pruefbericht'),
					label: 'Prüfbericht',
					icon: 'report'
				},
				{
					path: '/it/berechtigungen',
					href: resolve('/it/berechtigungen'),
					label: 'Berechtigungen',
					icon: 'shield'
				}
			]
		},
		{
			label: '2 · Planung',
			items: [
				{
					path: '/it/einrichten',
					href: resolve('/it/einrichten'),
					label: 'Bereiche einrichten',
					icon: 'users',
					count: data.openFolders,
					// Die Seiten dahinter gehören dazu: Liste der Zuordnungen, Seite je Bereich
					also: ['/it/mapping', '/it/zustaendigkeiten']
				}
			]
		},
		{
			label: '3 · Abstimmung',
			items: [
				{
					path: '/it/rueckfragen',
					href: resolve('/it/rueckfragen'),
					label: 'Rückfragen',
					icon: 'message',
					count: data.openRequests
				}
			]
		},
		{
			label: '4 · Umzug',
			items: [
				{ path: '/it/teams', href: resolve('/it/teams'), label: 'Teams', icon: 'grid' },
				{ path: '/it/export', href: resolve('/it/export'), label: 'Export', icon: 'download' }
			]
		},
		{
			label: 'System',
			items: [
				{ path: '/it/quellen', href: resolve('/it/quellen'), label: 'Quellen', icon: 'drive' },
				{
					path: '/it/einstellungen',
					href: resolve('/it/einstellungen'),
					label: 'Einstellungen',
					icon: 'sliders'
				}
			]
		}
	]);

	// Unterseiten (z. B. ein einzelnes Mapping) gehören zum selben Menüpunkt. Verglichen
	// wird mit dem festen Pfad: resolve() liefert auf dem Server relative Adressen.
	const under = (path: string) =>
		page.url.pathname === path || (path !== '/it' && page.url.pathname.startsWith(path + '/'));
	const isCurrent = (path: string, also: string[] = []) => under(path) || also.some(under);
</script>

<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<div class="shell">
	<nav aria-label="Hauptnavigation">
		<div class="brand"><Logo /> fileshift</div>
		<a href={resolve('/it')} aria-current={isCurrent('/it') ? 'page' : undefined}>
			<span class="label"><Icon name="home" /> Übersicht</span>
		</a>
		{#each groups as group (group.label)}
			<div class="group" role="group" aria-label={group.label}>
				<div class="group-label" aria-hidden="true">{group.label}</div>
				{#each group.items as item (item.path)}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- oben mit resolve() gebaut -->
					<a href={item.href} aria-current={isCurrent(item.path, item.also) ? 'page' : undefined}>
						<span class="label"><Icon name={item.icon} /> {item.label}</span>
						{#if item.count}
							<span class="count">{item.count}<span class="visually-hidden"> offen</span></span>
						{/if}
					</a>
				{/each}
			</div>
		{/each}
		<div class="foot">
			<div class="who">
				{data.user.displayName}<br /><span>{data.isAdmin ? 'IT-Verwaltung' : 'IT-Lesen'}</span>
			</div>
			<ThemeSwitch theme={data.theme} />
			<form method="POST" action="/abmelden">
				<button type="submit" class="logout">Abmelden</button>
			</form>
			<p class="version">fileshift Version {__APP_VERSION__}</p>
		</div>
	</nav>
	<main id="inhalt" tabindex="-1" class="page">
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
		flex: 1 1 232px;
		max-width: 248px;
		background: var(--nav-bg);
		padding: 20px 14px 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		/* Bleibt beim Blättern stehen: Konto, Darstellung und Abmelden sind immer erreichbar */
		position: sticky;
		top: 0;
		align-self: flex-start;
		height: 100vh;
		height: 100dvh;
		overflow-y: auto;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		color: #fff;
		font-weight: 700;
		font-size: 17px;
		padding: 4px 10px 16px;
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin-top: 16px;
	}
	.group-label {
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: #98a2b3;
		padding: 0 10px 6px;
	}
	nav a {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		min-height: 36px;
		padding: 0 10px;
		border-radius: 8px;
		color: var(--nav-text);
		text-decoration: none;
		font-size: 14px;
	}
	.label {
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: 10px;
		color: inherit;
		font-size: inherit;
		font-weight: inherit;
	}
	nav a:hover,
	nav a[aria-current='page'] {
		background: var(--nav-active);
		color: #fff;
	}
	nav a[aria-current='page'] {
		font-weight: 600;
	}
	.count {
		background: #2457c5;
		color: #fff;
		border-radius: 999px;
		padding: 0 8px;
		font-size: 12px;
		font-weight: 600;
		line-height: 20px;
	}
	.foot {
		margin-top: auto;
		display: flex;
		flex-direction: column;
		gap: 10px;
		/* Klebt unten, auch wenn das Menü höher ist als das Fenster */
		position: sticky;
		bottom: 0;
		background: var(--nav-bg);
		border-top: 1px solid #2c323c;
		margin-inline: -14px;
		padding: 14px 24px 20px;
	}
	.who {
		color: #fff;
		font-size: 13px;
		font-weight: 500;
	}
	.who span {
		color: #98a2b3;
		font-size: 12px;
		font-weight: 400;
	}
	.version {
		margin: 0;
		color: #98a2b3;
		font-size: 12px;
		text-align: center;
	}
	.logout {
		width: 100%;
		min-height: 40px;
		border: 1px solid #3d4450;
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
			position: static;
			height: auto;
			overflow: visible;
		}
		.foot {
			position: static;
		}
		main {
			padding: 24px 16px;
		}
	}
</style>
