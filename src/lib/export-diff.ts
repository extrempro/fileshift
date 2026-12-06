/**
 * Vergleich zwischen dem, was beim Export für Migration Manager in der Datei stand, und der
 * Zuordnung von heute. Eine Aufgabe in Migration Manager ist ein Paar aus Quelle und Ziel: Ändert
 * sich das Ziel einer Quelle, braucht es eine neue Aufgabe, und die alte muss weg.
 * Hier steht alles ohne Datenbank.
 */
import { toMigrationCsv } from './migration-csv.ts';

/** Eine Zeile der Datei, wie sie gemerkt wird */
export interface SnapshotRow {
	/** Quelle für Migration Manager (UNC-Pfad plus Ordner) */
	source: string;
	site: string;
	library: string;
	folder: string;
	/** Zum Anzeigen */
	sourceName: string;
	sourcePath: string;
}

export interface ExportDiff {
	/** Neue Quellen: Sie brauchen eine Aufgabe */
	added: SnapshotRow[];
	/** Gleiche Quelle, anderes Ziel: neue Aufgabe, die alte löschen */
	changed: { before: SnapshotRow; after: SnapshotRow }[];
	/** Quellen, die nicht mehr in der Liste stehen: Aufgabe in Migration Manager löschen */
	removed: SnapshotRow[];
}

const key = (r: SnapshotRow) => r.source.toLowerCase();
const sameTarget = (a: SnapshotRow, b: SnapshotRow) =>
	a.site === b.site && a.library === b.library && a.folder === b.folder;

/** Was hat sich zwischen zwei Ständen der Liste geändert? */
export function diffExport(before: SnapshotRow[], now: SnapshotRow[]): ExportDiff {
	const old = new Map(before.map((r) => [key(r), r]));
	const cur = new Map(now.map((r) => [key(r), r]));
	const diff: ExportDiff = { added: [], changed: [], removed: [] };
	for (const [k, r] of cur) {
		const prev = old.get(k);
		if (!prev) diff.added.push(r);
		else if (!sameTarget(prev, r)) diff.changed.push({ before: prev, after: r });
	}
	for (const [k, r] of old) if (!cur.has(k)) diff.removed.push(r);
	const bySource = (a: SnapshotRow, b: SnapshotRow) => a.source.localeCompare(b.source, 'de');
	diff.added.sort(bySource);
	diff.removed.sort(bySource);
	diff.changed.sort((a, b) => bySource(a.after, b.after));
	return diff;
}

/** Gibt es etwas zu tun? */
export const hasChanges = (d: ExportDiff) =>
	d.added.length + d.changed.length + d.removed.length > 0;

/** Die Zusatzliste: nur die Zeilen, für die es eine neue Aufgabe braucht. */
export function deltaCsv(d: ExportDiff): string {
	return toMigrationCsv(
		[...d.added, ...d.changed.map((c) => c.after)].map((r) => ({
			source: r.source,
			site: r.site,
			library: r.library,
			folder: r.folder
		}))
	);
}

/** Liest gemerkte Zeilen aus der Datenbank (jsonb); Unbrauchbares fällt weg. */
export function parseSnapshotRows(value: unknown): SnapshotRow[] {
	if (!Array.isArray(value)) return [];
	const str = (v: unknown) => (typeof v === 'string' ? v : '');
	return value
		.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
		.map((r) => ({
			source: str(r.source),
			site: str(r.site),
			library: str(r.library),
			folder: str(r.folder),
			sourceName: str(r.sourceName),
			sourcePath: str(r.sourcePath)
		}))
		.filter((r) => r.source !== '');
}
