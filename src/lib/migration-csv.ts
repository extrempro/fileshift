/**
 * Datei für den Massen-Upload in Migration Manager (docs/spec.md, Abschnitt 11).
 *
 * Format laut Microsoft: sechs Spalten je Zeile, UTF-8, Kopfzeile erlaubt:
 * Quellpfad, leer, leer, Adresse der Site, Name der Bibliothek, Unterordner.
 * Die Datei wird von Migration Manager gelesen, nicht von Excel: Werte werden deshalb
 * nicht gegen Formeln entschärft, sonst stimmten die Pfade nicht mehr.
 */

export interface FolderAddress {
	/** Adresse der Site, z. B. https://example.sharepoint.com/sites/Finanzen */
	site: string;
	/** Teil der Adresse, der für die Bibliothek steht, z. B. „Shared Documents“ */
	libraryPath: string;
	/** Ordner in der Bibliothek, leer für die oberste Ebene */
	folder: string;
}

/** Zerlegt die Adresse eines Dateiordners in Site, Bibliothek und Ordner. */
export function splitFolderUrl(value: string): FolderAddress | null {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:') return null;
	const raw = url.pathname.split('/').filter(Boolean);
	if (raw.length < 3 || !['sites', 'teams'].includes(raw[0].toLowerCase())) return null;
	let decoded: string[];
	try {
		decoded = raw.slice(2).map((s) => decodeURIComponent(s));
	} catch {
		return null;
	}
	return {
		site: `${url.origin}/${raw[0]}/${raw[1]}`,
		libraryPath: decoded[0],
		folder: decoded.slice(1).join('/')
	};
}

/** Hängt Ordner aneinander, ohne doppelte oder äußere Schrägstriche. */
export function joinFolders(...parts: string[]): string {
	return parts
		.flatMap((p) => p.split('/'))
		.filter(Boolean)
		.join('/');
}

/** Quellordner aus Sicht des Migrations-Agenten: UNC-Pfad der Freigabe plus Ordner. */
export function uncJoin(base: string, rel: string): string {
	const root = base.replace(/[\\/]+$/, '');
	const tail = rel.split('/').filter(Boolean).join('\\');
	return tail ? `${root}\\${tail}` : root;
}

/** Zelle: nur wenn nötig in Anführungszeichen. */
export function mmCell(value: string): string {
	return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export interface MigrationRow {
	source: string;
	site: string;
	library: string;
	folder: string;
}

export const MIGRATION_HEADER = 'FileSharePath,,,SharePointSite,DocLibrary,DocSubFolder';

export function toMigrationCsv(rows: MigrationRow[]): string {
	const lines = rows.map((r) =>
		[r.source, '', '', r.site, r.library, r.folder].map(mmCell).join(',')
	);
	return [MIGRATION_HEADER, ...lines].join('\r\n') + '\r\n';
}

export const DEFAULT_LIBRARY = 'Documents';

/** Prüft den Namen der Bibliothek; gibt eine Meldung zurück oder null. */
export function validateLibraryName(name: string): string | null {
	const v = name.trim();
	if (!v) return 'Bitte gib den Namen der Bibliothek an.';
	if (v.length > 100) return 'Der Name darf höchstens 100 Zeichen lang sein.';
	if (/["*:<>?/\\|\r\n\t]/.test(v)) return 'Der Name enthält unzulässige Zeichen.';
	// Die Datei wird auch in Excel geöffnet: kein Anfang, den Excel als Formel liest
	if (/^[=+\-@]/.test(v)) return 'Der Name darf nicht mit =, +, - oder @ beginnen.';
	return null;
}

/** Liegt der Pfad im Ordner (oder ist er der Ordner)? */
export function isUnder(path: string, folder: string): boolean {
	return folder === '' || path === folder || path.startsWith(folder + '/');
}

/** Der tiefste Ordner aus der Liste, in dem der Pfad liegt; strict: nicht der Pfad selbst. */
export function nearest<T extends { sourcePath: string }>(
	path: string,
	rows: T[],
	strict = false
): T | null {
	let best: T | null = null;
	for (const r of rows) {
		if (!isUnder(path, r.sourcePath) || (strict && r.sourcePath === path)) continue;
		if (!best || r.sourcePath.length > best.sourcePath.length) best = r;
	}
	return best;
}
