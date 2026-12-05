/**
 * Kurzer Merker für Zahlen über Funde, deren Berechnung alle Funde liest (Kennzahlen im
 * Prüfbericht, Blocker je Ordner im Ordnerbaum). Diese Zahlen ändern sich nur durch einen Scan
 * (neue Kennung im Schlüssel), eine neue Prüfung eines Bereichs oder eine Ausnahme. Zuordnungen
 * ändern sie nicht; gerade dabei wird der Ordnerbaum aber nach jedem Klick neu geladen.
 *
 * Gilt je Prozess und höchstens `TTL_MS`: Eine neue Prüfung durch den Worker ist spätestens
 * danach sichtbar. Eine Ausnahme leert den Merker sofort.
 */
const TTL_MS = 30_000;
const MAX_ENTRIES = 500;
const cache = new Map<string, { at: number; value: unknown }>();

export async function rememberFindingStat<T>(key: string, compute: () => Promise<T>): Promise<T> {
	const hit = cache.get(key);
	if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
	const value = await compute();
	if (cache.size >= MAX_ENTRIES) cache.clear();
	cache.set(key, { at: Date.now(), value });
	return value;
}

export function forgetFindingStats() {
	cache.clear();
}
