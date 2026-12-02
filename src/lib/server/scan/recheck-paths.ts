/** Pfad-Hilfen der Nachprüfung, ohne Datenbank. */

/** Ordner, die nicht in einem anderen Ordner der Liste liegen. */
export function topRoots(paths: string[]): string[] {
	const sorted = [...new Set(paths)].sort((a, b) => a.length - b.length);
	const out: string[] = [];
	for (const p of sorted) {
		if (!out.some((r) => r === '' || p === r || p.startsWith(r + '/'))) out.push(p);
	}
	return out;
}

/** Nur Pfade innerhalb der Quelle: kein „..“, kein absoluter Pfad. */
export function isSafeRelPath(path: string): boolean {
	return !path.startsWith('/') && !path.split('/').some((s) => s === '..' || s === '.');
}
