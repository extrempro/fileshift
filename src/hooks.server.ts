import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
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
