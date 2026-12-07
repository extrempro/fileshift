/**
 * Bedingungen „liegt unter diesem Ordner“ so, dass PostgreSQL den Index über
 * (scan_id, source_id, path COLLATE "C") nutzen kann. `left(path, n) = …` kann das nicht:
 * Bei Hunderttausenden Funden liest die Datenbank dann für jede Abfrage alle Zeilen.
 */
import { sql, type SQL } from 'drizzle-orm';

type Table = 'finding' | 'folder' | 'file';

/** Der Ordner selbst oder etwas darunter. „0“ ist das Zeichen nach „/“. */
export function within(table: Table, path: string): SQL {
	const col = sql.raw(`"${table}"."path" collate "C"`);
	return sql`(${col} = ${path} or (${col} >= ${`${path}/`} and ${col} < ${`${path}0`}))`;
}

/** Alles, dessen Pfad mit `prefix` beginnt (leer: alles). Der Präfix endet üblicherweise auf „/“. */
export function startsWith(table: Table, prefix: string): SQL {
	if (prefix === '') return sql`true`;
	const col = sql.raw(`"${table}"."path" collate "C"`);
	// obere Grenze: letztes Zeichen um eins erhöht
	const last = prefix.codePointAt(prefix.length - 1)!;
	const upper = prefix.slice(0, -1) + String.fromCodePoint(last + 1);
	return sql`(${col} >= ${prefix} and ${col} < ${upper})`;
}

export interface ScopeMapping {
	sourceId: string;
	sourcePath: string;
	areaId: string | null;
	targetKind: string;
}

const below = (child: string, parent: string) => child.startsWith(`${parent}/`);

/**
 * Funde eines Bereichs: Der Pfad liegt in einem Ordner des Bereichs, der umzieht. Gibt es für
 * einen Unterordner eine eigene Zeile (egal welches Bereichs), entscheidet die tiefste.
 * `all`: alle Mapping-Zeilen. Ohne passende Zeile ist die Bedingung „false“.
 */
export function areaScopeOf(areaId: string, all: ScopeMapping[]): SQL {
	const mine = all.filter((m) => m.areaId === areaId && m.targetKind !== 'nas');
	if (mine.length === 0) return sql`false`;
	const parts = mine.map((m) => {
		const deeper = all.filter(
			(d) => d.sourceId === m.sourceId && below(d.sourcePath, m.sourcePath)
		);
		const inside = sql`"finding"."source_id" = ${m.sourceId} and ${within('finding', m.sourcePath)}`;
		if (deeper.length === 0) return sql`(${inside})`;
		const cut = sql.join(
			deeper.map((d) => within('finding', d.sourcePath)),
			sql` or `
		);
		return sql`(${inside} and not (${cut}))`;
	});
	return sql`(${sql.join(parts, sql` or `)})`;
}
