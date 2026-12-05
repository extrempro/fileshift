<script lang="ts">
	import Logo from '#lib/components/Logo.svelte';
	import ThemeSwitch from '#lib/components/ThemeSwitch.svelte';
	let { data, children } = $props();
</script>

<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<header>
	<div class="inner">
		<span class="brand"><Logo /> <strong>Umzug in Teams</strong></span>
		<div class="right">
			<span class="muted">{data.user.displayName}</span>
			<ThemeSwitch theme={data.theme} words />
			<form method="POST" action="/abmelden">
				<button class="btn btn-secondary" type="submit">Abmelden</button>
			</form>
		</div>
	</div>
</header>

<main class="inner" id="inhalt" tabindex="-1">
	{@render children()}
</main>

<style>
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 16px;
	}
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
	header {
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.inner {
		max-width: 1080px;
		margin: 0 auto;
		padding: 14px 24px;
	}
	header .inner {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: center;
		justify-content: space-between;
	}
	.right {
		display: flex;
		gap: 12px;
		align-items: center;
		flex-wrap: wrap;
	}
	main {
		padding-top: 28px;
		padding-bottom: 48px;
	}
</style>
