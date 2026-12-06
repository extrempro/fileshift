/**
 * Gegenprobe: Passt das, was laut Bericht von Migration Manager als Aufgaben angelegt ist, zur
 * Liste, die fileshift für den Bereich erwartet? So fällt auf, wenn die falsche Liste hochgeladen
 * wurde (anderer Bereich, alte Datei, ganze Liste statt Zusatzliste). Reine Funktionen.
 */
import { sourceKey } from './migration-reports.ts';

export interface ExpectedRow {
	source: string;
	site: string;
	folder: string;
}

export interface ReportTask {
	source: string;
	destination: string;
}

export interface ReportCheck {
	/** Erwartete Zeilen ohne Aufgabe: nicht hochgeladen */
	missing: string[];
	/** Aufgaben, die zu keinem Bereich gehören: alte Liste oder Tippfehler */
	unknown: string[];
	/** Quellen mit mehr als einer Aufgabe */
	duplicates: string[];
	/** Aufgaben des Bereichs mit anderem Ziel als erwartet */
	wrongTarget: { source: string; expected: string; actual: string }[];
	/** Aufgaben anderer Bereiche im selben Bericht (kein Fehler) */
	otherAreas: number;
}

const norm = (v: string) => {
	let s = v.trim();
	try {
		s = decodeURI(s);
	} catch {
		/* Adresse bleibt, wie sie ist */
	}
	return s.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
};

/**
 * Zeigt das Ziel einer Aufgabe auf Site und Ordner der Zeile? Die Bibliothek steht in der Adresse
 * unter einem anderen Namen als angezeigt („Shared Documents“ statt „Dokumente“) und zählt
 * deshalb nicht: geprüft wird, dass die Adresse mit der Site beginnt, danach genau ein Teil für
 * die Bibliothek folgt und dann der Ordner.
 */
export function destinationMatches(destination: string, site: string, folder: string): boolean {
	const d = norm(destination);
	const s = norm(site);
	if (!d.startsWith(`${s}/`)) return false;
	const rest = d.slice(s.length + 1).split('/');
	const f = norm(folder).replace(/^\/+/, '');
	const wanted = f === '' ? [] : f.split('/');
	return rest.length === wanted.length + 1 && rest.slice(1).join('/') === wanted.join('/');
}

/**
 * Vergleicht die Aufgaben eines Berichts mit der erwarteten Liste des Bereichs. `otherSources`
 * sind die Quellen der übrigen Bereiche: Deren Aufgaben im selben Bericht sind in Ordnung.
 */
export function checkReport(
	expected: ExpectedRow[],
	tasks: ReportTask[],
	otherSources: string[]
): ReportCheck {
	const want = new Map(expected.map((r) => [sourceKey(r.source), r]));
	const others = new Set(otherSources.map(sourceKey));
	const seen = new Map<string, number>();
	const check: ReportCheck = {
		missing: [],
		unknown: [],
		duplicates: [],
		wrongTarget: [],
		otherAreas: 0
	};
	for (const t of tasks) {
		const key = sourceKey(t.source);
		seen.set(key, (seen.get(key) ?? 0) + 1);
		const row = want.get(key);
		if (row) {
			if (
				(seen.get(key) ?? 0) === 1 &&
				t.destination &&
				!destinationMatches(t.destination, row.site, row.folder)
			) {
				check.wrongTarget.push({
					source: row.source,
					expected: [row.site, row.folder].filter(Boolean).join(' · '),
					actual: t.destination
				});
			}
		} else if (others.has(key)) {
			if ((seen.get(key) ?? 0) === 1) check.otherAreas++;
		} else if ((seen.get(key) ?? 0) === 1) {
			check.unknown.push(t.source);
		}
	}
	for (const [key, n] of seen) {
		if (n > 1 && want.has(key)) check.duplicates.push(want.get(key)!.source);
	}
	for (const [key, r] of want) if (!seen.has(key)) check.missing.push(r.source);
	check.missing.sort();
	check.unknown.sort();
	check.duplicates.sort();
	return check;
}

/** Passt alles? Aufgaben anderer Bereiche zählen nicht als Fehler. */
export const reportCheckClean = (c: ReportCheck) =>
	c.missing.length + c.unknown.length + c.duplicates.length + c.wrongTarget.length === 0;

/** Liest eine gespeicherte Gegenprobe (jsonb). */
export function parseReportCheck(value: unknown): ReportCheck | null {
	if (!value || typeof value !== 'object') return null;
	const v = value as Record<string, unknown>;
	const list = (x: unknown) => (Array.isArray(x) ? x.filter((s) => typeof s === 'string') : []);
	return {
		missing: list(v.missing),
		unknown: list(v.unknown),
		duplicates: list(v.duplicates),
		wrongTarget: Array.isArray(v.wrongTarget)
			? v.wrongTarget
					.filter((w): w is Record<string, unknown> => !!w && typeof w === 'object')
					.map((w) => ({
						source: String(w.source ?? ''),
						expected: String(w.expected ?? ''),
						actual: String(w.actual ?? '')
					}))
			: [],
		otherAreas: typeof v.otherAreas === 'number' ? v.otherAreas : 0
	};
}
