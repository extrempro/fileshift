/**
 * Query-String mit geänderten Parametern. Leere Werte (null, '') entfernen den
 * Parameter. Gibt '' oder '?a=b' zurück.
 */
export function withParams(search: string, changes: Record<string, string | null>): string {
	const params = new URLSearchParams(search);
	for (const [key, value] of Object.entries(changes)) {
		if (value === null || value === '') params.delete(key);
		else params.set(key, value);
	}
	const query = params.toString();
	return query ? `?${query}` : '';
}
