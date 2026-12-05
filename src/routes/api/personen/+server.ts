import { error, json } from '@sveltejs/kit';
import { canSeeIt } from '#lib/server/auth/access.ts';
import { allowPersonSearch, searchPeople, TOO_MANY_SEARCHES } from '#lib/server/person-search.ts';

/**
 * Personensuche für die Eingabefelder. Nur für die IT und für Verantwortliche und
 * Vertretungen eines Bereichs: Sie brauchen sie, um Personen zuzuweisen bzw. Zugriff zu geben.
 */
export async function GET({ url, locals }) {
	const p = locals.principal;
	if (!p) error(401, 'Bitte melde dich an.');
	if (!canSeeIt(p) && p.areas.length === 0) error(403, 'Kein Zugriff.');
	if (!allowPersonSearch(p.accountId)) error(429, TOO_MANY_SEARCHES);
	const result = await searchPeople(url.searchParams.get('q') ?? '');
	return json(result, { headers: { 'Cache-Control': 'no-store' } });
}
