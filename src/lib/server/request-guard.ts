/**
 * Prüfungen, die für jede Anfrage gelten, bevor eine Route sie sieht (hooks.server.ts):
 * Herkunft ändernder Anfragen und Eingaben, die die Datenbank nicht annimmt.
 */

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Ändert die Anfrage etwas (alles außer GET, HEAD, OPTIONS)? */
export function isUnsafeMethod(method: string): boolean {
	return !SAFE_METHODS.has(method.toUpperCase());
}

/**
 * Kommt eine ändernde Anfrage von woanders als der eigenen Adresse? SvelteKit prüft die Herkunft
 * nur bei Formular-Inhalten; hier gilt sie für jeden Inhaltstyp, auch für JSON oder ohne Angabe.
 * Ohne `Origin` gilt die Anfrage als fremd: Browser senden ihn bei jeder ändernden Anfrage mit.
 */
export function isForeignOrigin(method: string, origin: string | null, own: string): boolean {
	if (!isUnsafeMethod(method)) return false;
	return origin !== own;
}

/**
 * Kommt ein Abruf (GET) von woanders als von einer Seite der Anwendung selbst? Für die wenigen
 * Downloads, die dabei etwas festhalten (Export für Migration Manager): Ein Link auf einer fremden
 * Seite oder in einer E-Mail darf sie nicht auslösen, das Sitzungs-Cookie (`SameSite=Lax`) käme
 * dabei mit. Maßgeblich ist `Sec-Fetch-Site`; fehlt es (alte Browser), zählt der `Referer`.
 */
export function isForeignNavigation(
	secFetchSite: string | null,
	referer: string | null,
	own: string
): boolean {
	if (secFetchSite) return secFetchSite !== 'same-origin';
	return !referer || !(referer === own || referer.startsWith(`${own}/`));
}

/**
 * Steht im Pfad ein Zeichen kodiert, das nie kodiert werden muss (Buchstabe, Ziffer, `-._~`)?
 * Kein Browser schreibt `/%69t` statt `/it`; so eine Adresse dient nur dazu, Prüfungen zu umgehen,
 * die auf den geschriebenen Pfad schauen.
 */
export function hasEncodedPlain(pathname: string): boolean {
	return /%(?:[46][1-9a-f]|[57][0-9a]|3[0-9]|2[de]|5f|7e)/i.test(pathname);
}

/** Geschützter Teil der Anwendung, zu dem eine Anfrage gehört */
export type Zone = { kind: 'it' } | { kind: 'bereich'; areaId: string | null };

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/**
 * Zu welchem geschützten Teil gehört die Anfrage? Maßgeblich ist die Route, die SvelteKit
 * tatsächlich ausführt (`route.id`), nicht der geschriebene Pfad: SvelteKit dekodiert den Pfad
 * vor der Zuordnung, `/%69t/teams` landet also bei `/it/teams`. Der dekodierte Pfad zählt
 * zusätzlich, damit auch Adressen ohne Route (404) unter `/it` und `/bereich` geschützt bleiben.
 * `'invalid'` heißt: Der Pfad lässt sich nicht dekodieren, die Anfrage ist abzulehnen.
 */
export function zoneOf(
	routeId: string | null,
	pathname: string,
	areaParam: string | undefined
): Zone | null | 'invalid' {
	let path: string;
	try {
		path = decodeURIComponent(pathname);
	} catch {
		return 'invalid';
	}
	const route = routeId ?? '';
	if (under(route, '/it') || under(path, '/it')) return { kind: 'it' };
	if (under(route, '/bereich')) return { kind: 'bereich', areaId: areaParam ?? null };
	if (under(path, '/bereich')) return { kind: 'bereich', areaId: path.split('/')[2] || null };
	return null;
}

const hasNul = (value: string) => value.includes('\0');

/**
 * Enthält die Adresse ein NUL-Zeichen? PostgreSQL nimmt es in Texten nicht an; ohne diese
 * Prüfung endet eine solche Anfrage in einem Serverfehler statt in einer klaren Ablehnung.
 */
export function urlHasNul(url: URL): boolean {
	if (/%00/i.test(url.pathname) || hasNul(url.pathname)) return true;
	for (const [key, value] of url.searchParams) if (hasNul(key) || hasNul(value)) return true;
	return false;
}

const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data'];
const isFormType = (type: string) => FORM_TYPES.some((t) => type.startsWith(t));

/**
 * Schickt eine ändernde Anfrage etwas anderes als ein Formular? Jede Route liest nur Formulare;
 * JSON, Text oder XML enden sonst in einem Serverfehler. Ohne Inhalt (etwa Abmelden per Knopf
 * ohne Felder) ist kein Inhaltstyp nötig.
 */
export function isUnsupportedBody(
	method: string,
	contentType: string | null,
	contentLength: string | null
): boolean {
	if (!isUnsafeMethod(method)) return false;
	const type = (contentType ?? '').trim().toLowerCase();
	if (type === '') return contentLength !== null && contentLength !== '0';
	return !isFormType(type);
}

/**
 * Prüft das Formular einer ändernden Anfrage an einer Kopie: `'nul'`, wenn ein Feldname oder
 * Textfeld das NUL-Zeichen enthält, `'unreadable'`, wenn sich das Formular nicht lesen lässt
 * (kaputte Trennung in multipart). Hochgeladene Dateien bleiben ungeprüft: Ihr Inhalt wird beim
 * Einlesen gesäubert.
 */
export async function formProblem(request: Request): Promise<'nul' | 'unreadable' | null> {
	if (!isUnsafeMethod(request.method)) return null;
	const type = (request.headers.get('content-type') ?? '').toLowerCase();
	try {
		if (type.startsWith('application/x-www-form-urlencoded')) {
			// Ein wörtliches Prozentzeichen steht hier als %25: „%00“ ist immer das NUL-Zeichen
			const body = await request.clone().text();
			return /%00/i.test(body) || hasNul(body) ? 'nul' : null;
		}
		if (type.startsWith('multipart/form-data')) {
			const form = await request.clone().formData();
			for (const [key, value] of form) {
				if (hasNul(key) || (typeof value === 'string' && hasNul(value))) return 'nul';
				if (typeof value !== 'string' && hasNul(value.name)) return 'nul';
			}
		}
	} catch {
		return 'unreadable';
	}
	return null;
}

/** Enthält ein Formular ein NUL-Zeichen in einem Feldnamen oder Textfeld? */
export async function formHasNul(request: Request): Promise<boolean> {
	return (await formProblem(request)) === 'nul';
}

/** So oft steht ein abgelehnter Zugriff derselben Person auf dieselbe Adresse im Verlauf */
const DENIED_EVERY_MS = 60_000;
/** Mehr Einträge je Person schreibt der Verlauf in zehn Minuten nicht, egal auf welche Adressen */
const DENIED_PER_ACCOUNT = 20;
const DENIED_WINDOW_MS = 10 * 60_000;
const DENIED_MAX_KEYS = 2000;
const deniedAt = new Map<string, number>();
const deniedByAccount = new Map<string, { from: number; count: number }>();

/**
 * Soll dieser abgelehnte Zugriff in den Verlauf? Höchstens einmal je Minute, Person und Adresse
 * und höchstens 20 Einträge je Person in zehn Minuten: Wer Adressen durchprobiert, füllt den
 * Verlauf damit nicht.
 */
export function shouldLogDenied(accountId: string, path: string, now = Date.now()): boolean {
	const key = `${accountId} ${path}`;
	const last = deniedAt.get(key);
	if (last !== undefined && now - last < DENIED_EVERY_MS) return false;
	let window = deniedByAccount.get(accountId);
	if (!window || now - window.from >= DENIED_WINDOW_MS) window = { from: now, count: 0 };
	if (window.count >= DENIED_PER_ACCOUNT) return false;
	window.count += 1;
	if (deniedByAccount.size >= DENIED_MAX_KEYS) deniedByAccount.clear();
	deniedByAccount.set(accountId, window);
	if (deniedAt.size >= DENIED_MAX_KEYS) deniedAt.clear();
	deniedAt.set(key, now);
	return true;
}

/** Für Tests. */
export function forgetDenied() {
	deniedAt.clear();
	deniedByAccount.clear();
}

/** Seitenzahl aus der Adresse: mindestens 1, höchstens eine Million, sonst 1. */
export function pageNumber(value: string | null): number {
	const n = Math.floor(Number(value));
	if (!Number.isFinite(n) || n < 1) return 1;
	return Math.min(n, 1_000_000);
}
