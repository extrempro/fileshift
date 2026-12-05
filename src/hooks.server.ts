import type { RequestEvent } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { canSeeIt, canWorkInArea } from '#lib/server/auth/access.ts';
import { SESSION_COOKIE, validateSession } from '#lib/server/auth/session.ts';
import { audit } from '#lib/server/audit.ts';
import {
	formProblem,
	hasEncodedPlain,
	isForeignOrigin,
	isUnsupportedBody,
	shouldLogDenied,
	urlHasNul,
	zoneOf
} from '#lib/server/request-guard.ts';

/** Beim Start ausstehende Migrationen einspielen (abschaltbar mit MIGRATE_ON_START=false). */
export const init: ServerInit = async () => {
	if (process.env.MIGRATE_ON_START === 'false') return;
	const { runMigrations } = await import('#lib/server/db/migrate.ts');
	await runMigrations();
};

const THEMES = new Set(['auto', 'hell', 'dunkel']);

/** Kopfzeilen für jede Antwort, auch für die, die schon hier entstehen. */
function secured(response: Response, event: RequestEvent): Response {
	const h = response.headers;
	h.set('X-Content-Type-Options', 'nosniff');
	h.set('Referrer-Policy', 'same-origin');
	h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
	h.set('Cross-Origin-Opener-Policy', 'same-origin');
	h.set('Cross-Origin-Resource-Policy', 'same-origin');
	// Nur über HTTPS sinnvoll: Der Browser merkt sich ein Jahr lang, dass es kein HTTP gibt
	if (event.url.protocol === 'https:') {
		h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
	}
	if (event.locals.principal) h.set('Cache-Control', 'no-store');
	return response;
}

/** Zur Anmeldung schicken; ein ungültiges Sitzungs-Cookie dabei aus dem Browser nehmen. */
function toLogin(event: RequestEvent, staleCookie: boolean): Response {
	const headers = new Headers({
		Location: `/anmelden?ziel=${encodeURIComponent(event.url.pathname)}`
	});
	if (staleCookie) {
		headers.append(
			'Set-Cookie',
			`${SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`
		);
	}
	return secured(new Response(null, { status: 303, headers }), event);
}

/** Abgelehnten Zugriff einer angemeldeten Person im Verlauf festhalten (gedrosselt). */
async function logDenied(event: RequestEvent): Promise<void> {
	const p = event.locals.principal;
	if (!p) return;
	// Nur der Pfad, höchstens 300 Zeichen: Suchbegriffe und Eingaben gehören nicht in den Verlauf
	const path = event.url.pathname.slice(0, 300);
	if (!shouldLogDenied(p.accountId, path)) return;
	await audit({
		accountId: p.accountId,
		action: 'zugriff.verweigert',
		after: { method: event.request.method, path }
	}).catch((err) => console.error('Verlauf (abgelehnter Zugriff):', err));
}

export const handle: Handle = async ({ event, resolve }) => {
	const themeCookie = event.cookies.get('fileshift-darstellung') ?? 'auto';
	event.locals.theme = (THEMES.has(themeCookie) ? themeCookie : 'auto') as App.Locals['theme'];
	event.locals.principal = null;
	event.locals.sessionId = null;

	// Ändernde Anfragen nur von der eigenen Adresse, bei jedem Inhaltstyp (SvelteKit prüft das
	// nur für Formulare). Schützt auch Abmelden und die Wahl der Darstellung.
	if (
		isForeignOrigin(event.request.method, event.request.headers.get('origin'), event.url.origin)
	) {
		return secured(new Response('Anfrage fremder Herkunft abgelehnt', { status: 403 }), event);
	}
	// Routen lesen nur Formulare: Anderes gleich mit 415 ablehnen statt mit einem Serverfehler
	if (
		isUnsupportedBody(
			event.request.method,
			event.request.headers.get('content-type'),
			event.request.headers.get('content-length')
		)
	) {
		return secured(new Response('Nur Formulare werden angenommen', { status: 415 }), event);
	}
	// Das NUL-Zeichen nimmt die Datenbank nicht an: klar ablehnen statt Serverfehler
	if (urlHasNul(event.url)) {
		return secured(new Response('Ungültige Eingabe', { status: 400 }), event);
	}
	// Zu welchem geschützten Teil gehört die Anfrage? Entscheidend ist die Route, die SvelteKit
	// ausführt, nicht der geschriebene Pfad: `/%69t/teams` ist dieselbe Seite wie `/it/teams`.
	// Solche Schreibweisen und Pfade, die sich nicht dekodieren lassen, werden ganz abgelehnt.
	const zone = zoneOf(event.route.id, event.url.pathname, event.params.id);
	if (zone === 'invalid' || hasEncodedPlain(event.url.pathname)) {
		return secured(new Response('Ungültige Adresse', { status: 400 }), event);
	}

	const token = event.cookies.get(SESSION_COOKIE);
	let staleCookie = false;
	if (token) {
		const result = await validateSession(token);
		if (result) {
			event.locals.principal = result.principal;
			event.locals.sessionId = result.sessionId;
		} else {
			event.cookies.delete(SESSION_COOKIE, { path: '/' });
			staleCookie = true;
		}
	}

	// Formulare erst nach der Anmeldung lesen: Ohne Sitzung schreibt keine Route Eingaben in die
	// Datenbank, und niemand Fremdes soll den Server große Formulare einlesen lassen.
	if (event.locals.principal && (await formProblem(event.request)) !== null) {
		return secured(new Response('Ungültige Eingabe', { status: 400 }), event);
	}

	// IT-Bereich zentral schützen: gilt für Seiten, ihre Daten (`__data.json`), Endpunkte und
	// Formular-Aktionen. Die Prüfung im Layout allein greift dafür nicht.
	if (zone?.kind === 'it') {
		if (!event.locals.principal) return toLogin(event, staleCookie);
		if (!canSeeIt(event.locals.principal)) {
			await logDenied(event);
			return secured(new Response('Kein Zugriff', { status: 403 }), event);
		}
	}

	// Bereichsansicht zentral schützen: Einen Bereich sieht und bearbeitet nur, wer
	// ihm zugewiesen ist. Gilt auch für Formular-Aktionen und Downloads.
	if (zone?.kind === 'bereich') {
		if (!event.locals.principal) return toLogin(event, staleCookie);
		if (zone.areaId && !canWorkInArea(event.locals.principal, zone.areaId)) {
			await logDenied(event);
			return secured(new Response('Kein Zugriff auf diesen Bereich', { status: 403 }), event);
		}
	}

	const response = await resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%fileshift.theme%', event.locals.theme)
	});
	// Auch was erst die Route ablehnt (z. B. Ändern ohne IT-Verwaltung), steht im Verlauf
	if (response.status === 403) await logDenied(event);
	return secured(response, event);
};
