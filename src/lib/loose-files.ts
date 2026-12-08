/**
 * Dateien ohne Ziel: Dateien, die direkt in der obersten Ebene eines Laufwerks, in einem
 * Sammelordner oder in einem anderen Ordner über den Zuordnungen liegen. Sie gehören zu keiner
 * Zeile, ziehen nicht um, werden nicht schreibgeschützt und nicht gelöscht. Hier steht alles ohne
 * Datenbank.
 */

/** Liegt `path` in `folder` oder ist es selbst? Leer steht für die oberste Ebene. */
const inside = (path: string, folder: string) =>
	folder === '' || path === folder || path.startsWith(`${folder}/`);

/**
 * Ordner je Laufwerk, deren eigene Dateien kein Ziel haben können: die oberste Ebene, jeder
 * Sammelordner und jeder Ordner über einer Zuordnung, soweit nicht selbst zugeordnet oder unter
 * einer Zuordnung.
 */
export function parentsWithoutTarget(
	sourceIds: string[],
	mapped: { sourceId: string; path: string }[],
	splits: { sourceId: string; path: string }[]
): Map<string, string[]> {
	const out = new Map<string, string[]>();
	for (const sourceId of sourceIds) {
		const own = mapped.filter((m) => m.sourceId === sourceId).map((m) => m.path);
		const candidates = new Set<string>(['']);
		for (const path of own) {
			const parts = path.split('/');
			for (let i = 1; i < parts.length; i++) candidates.add(parts.slice(0, i).join('/'));
		}
		for (const s of splits) if (s.sourceId === sourceId) candidates.add(s.path);
		const free = [...candidates].filter((c) => !own.some((m) => m !== '' && inside(c, m)));
		// Ist die oberste Ebene selbst zugeordnet, liegt alles darunter
		if (own.includes('')) free.length = 0;
		out.set(
			sourceId,
			free.sort((a, b) => a.localeCompare(b, 'de'))
		);
	}
	return out;
}
