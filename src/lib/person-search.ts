/** Personensuche: reine Hilfen für Server und Oberfläche. */

export const MIN_QUERY = 2;
export const MAX_QUERY = 100;
/** So viele Treffer zeigt die Suche höchstens */
export const MAX_HITS = 8;

export interface PersonHit {
	/** Objekt-ID in Entra */
	entraId: string;
	displayName: string;
	/** E-Mail-Adresse, sonst der Anmeldename */
	mail: string;
	department: string;
}

export interface PersonSearchResult {
	hits: PersonHit[];
	/** Treffer insgesamt; größer als hits.length, wenn nicht alle gezeigt werden */
	total: number;
	/** Woher die Treffer stammen: live aus Entra oder aus den schon bekannten Konten */
	source: 'entra' | 'local';
}

/** Suchtext säubern: Zeichen, die die Abfrage verändern könnten, entfallen. */
export function cleanQuery(input: string): string {
	return input
		.replace(/["\\\p{Cc}]/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, MAX_QUERY);
}

/** Abfrage an Microsoft Graph: Name, E-Mail oder Anmeldename, nur aktive Konten. */
export function graphUserSearch(query: string): string {
	const q = cleanQuery(query);
	const search = ['displayName', 'mail', 'userPrincipalName']
		.map((f) => `"${f}:${q}"`)
		.join(' OR ');
	const params = new URLSearchParams({
		$search: search,
		$filter: 'accountEnabled eq true',
		$select: 'id,displayName,mail,userPrincipalName,department',
		$orderby: 'displayName',
		$count: 'true',
		$top: String(MAX_HITS)
	});
	return `/users?${params.toString()}`;
}

/** Anfangsbuchstaben für den Kreis vor dem Namen: höchstens zwei. */
export function initials(name: string): string {
	const words = name
		.replace(/\(.*?\)/g, ' ')
		.split(/[\s,.-]+/)
		.filter((w) => /^\p{L}/u.test(w));
	if (words.length === 0) return '?';
	const first = words[0][0];
	const last = words.length > 1 ? words[words.length - 1][0] : '';
	return (first + last).toUpperCase();
}

/** Text unter der Liste: Zahl der Treffer. */
export function hitCountText(shown: number, total: number): string {
	if (shown === 0) return 'Nichts gefunden';
	if (total > shown) return `Die ersten ${shown} von ${total} Treffern`;
	return shown === 1 ? '1 Treffer' : `${shown} Treffer`;
}
