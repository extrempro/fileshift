import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { canSeeIt, canWorkInArea } from '#lib/server/auth/access.ts';
import { SESSION_COOKIE, validateSession } from '#lib/server/auth/session.ts';

/** Beim Start ausstehende Migrationen einspielen (abschaltbar mit MIGRATE_ON_START=false). */
export const init: ServerInit = async () => {
	if (process.env.MIGRATE_ON_START === 'false') return;
	const { runMigrations } = await import('#lib/server/db/migrate.ts');
	await runMigrations();
};

const THEMES = new Set(['auto', 'hell', 'dunkel']);

export const handle: Handle = async ({ event, resolve }) => {
	const themeCookie = event.cookies.get('fileshift-darstellung') ?? 'auto';
	event.locals.theme = (THEMES.has(themeCookie) ? themeCookie : 'auto') as App.Locals['theme'];
	event.locals.principal = null;
	event.locals.sessionId = null;

	const token = event.cookies.get(SESSION_COOKIE);
	if (token) {
		const result = await validateSession(token);
		if (result) {
			event.locals.principal = result.principal;
			event.locals.sessionId = result.sessionId;
		} else {
			event.cookies.delete(SESSION_COOKIE, { path: '/' });
		}
	}

	// IT-Bereich zentral schützen: gilt auch für Endpunkte und Formular-Aktionen,
	// für die die Prüfung im Layout nicht greift.
	const path = event.url.pathname;
	if (path === '/it' || path.startsWith('/it/')) {
		if (!event.locals.principal) {
			return new Response(null, {
				status: 303,
				headers: { Location: `/anmelden?ziel=${encodeURIComponent(path)}` }
			});
		}
		if (!canSeeIt(event.locals.principal)) {
			return new Response('Kein Zugriff', { status: 403 });
		}
	}

	// Bereichsansicht zentral schützen: Einen Bereich sieht und bearbeitet nur, wer
	// ihm zugewiesen ist. Gilt auch für Formular-Aktionen und Downloads.
	if (path === '/bereich' || path.startsWith('/bereich/')) {
		if (!event.locals.principal) {
			return new Response(null, {
				status: 303,
				headers: { Location: `/anmelden?ziel=${encodeURIComponent(path)}` }
			});
		}
		const areaId = path.split('/')[2];
		if (areaId && !canWorkInArea(event.locals.principal, areaId)) {
			return new Response('Kein Zugriff auf diesen Bereich', { status: 403 });
		}
	}

	const response = await resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%fileshift.theme%', event.locals.theme)
	});
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
	response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
	if (event.locals.principal) response.headers.set('Cache-Control', 'no-store');
	return response;
};
