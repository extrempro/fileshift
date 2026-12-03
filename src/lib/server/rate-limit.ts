/** Einfache Begrenzung je Schlüssel im Speicher des Prozesses (gleitendes Fenster). */
export function createRateLimit(max: number, windowMs: number) {
	const hits = new Map<string, number[]>();
	return (key: string, now = Date.now()): boolean => {
		const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
		if (recent.length >= max) {
			hits.set(key, recent);
			return false;
		}
		recent.push(now);
		hits.set(key, recent);
		// Speicher klein halten: alte Schlüssel gelegentlich entfernen
		if (hits.size > 5000) {
			for (const [k, list] of hits) if (list.every((t) => now - t >= windowMs)) hits.delete(k);
		}
		return true;
	};
}
