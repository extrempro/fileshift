import { error, json } from '@sveltejs/kit';
import { canSeeIt } from '#lib/server/auth/access.ts';
import { searchPeople } from '#lib/server/person-search.ts';
import { createRateLimit } from '#lib/server/rate-limit.ts';

/** Höchstens so viele Suchen je Person und Minute; Tippen mit Pause braucht deutlich weniger. */
const allow = createRateLimit(90, 60_000);

/**
 * Personensuche für die Eingabefelder. Nur für die IT und für Verantwortliche und
 * Vertretungen eines Bereichs: Sie brauchen sie, um Personen zuzuweisen bzw. Zugriff zu geben.
 */
export async function GET({ url, locals }) {
	const p = locals.principal;
	if (!p) error(401, 'Bitte melde dich an.');
	if (!canSeeIt(p) && p.areas.length === 0) error(403, 'Kein Zugriff.');
	if (!allow(p.accountId)) error(429, 'Zu viele Suchen. Bitte kurz warten.');
	const result = await searchPeople(url.searchParams.get('q') ?? '');
	return json(result, { headers: { 'Cache-Control': 'no-store' } });
}
