/**
 * Berichte von Migration Manager lesen (docs/spec.md, Abschnitt 12): die Zusammenfassung
 * über alle Aufgaben („Aggregate Summary Report.csv“) und die Fehlerliste einer Aufgabe
 * („ItemFailureReport.csv“). Spalten laut Microsoft-Dokumentation; reine Funktionen.
 */
import { csvRecords } from './csv.ts';

export interface TaskSummary {
	/** Quellordner, wie er in der Datei für den Massen-Upload stand */
	source: string;
	destination: string;
	/** success | failure | in progress | not started (wie von Migration Manager geliefert) */
	status: string;
	toMigrate: number | null;
	migrated: number | null;
	notMigrated: number | null;
	migratedBytes: number | null;
	failureReason: string;
}

export type FailureKind = 'transient' | 'permanent' | 'unknown';

export interface ItemFailure {
	source: string;
	itemName: string;
	category: string;
	message: string;
	errorCode: string;
	kind: FailureKind;
}

const num = (v: string | undefined): number | null => {
	if (v === undefined || v.trim() === '') return null;
	const n = Number(v.replace(/[\s.,](?=\d{3}\b)/g, ''));
	// Nur ganze Zahlen, die die Datenbank fassen kann; alles andere gilt als „nicht angegeben“
	return Number.isSafeInteger(n) && n >= 0 ? n : null;
};

/** Größte Zahl einer Zählspalte der Datenbank (integer) */
const MAX_COUNT = 2_147_483_647;
const count = (v: string | undefined): number | null => {
	const n = num(v);
	return n !== null && n <= MAX_COUNT ? n : null;
};

/** Pfad zum Vergleichen: Schrägstriche vereinheitlicht, ohne Schrägstrich am Ende, klein. */
export function sourceKey(path: string): string {
	return path.trim().replaceAll('/', '\\').replace(/\\+$/, '').toLowerCase();
}

export type ParseResult<T> = { ok: true; rows: T[] } | { ok: false; error: string };

/** Liest „Aggregate Summary Report.csv“: eine Zeile je Aufgabe. */
export function parseSummaryReport(csv: string): ParseResult<TaskSummary> {
	const { columns, rows } = csvRecords(csv);
	for (const need of ['source', 'status', 'migrated items']) {
		if (!columns.includes(need)) {
			return {
				ok: false,
				error: `Das ist nicht die Zusammenfassung von Migration Manager: Die Spalte „${need}“ fehlt.`
			};
		}
	}
	return {
		ok: true,
		rows: rows
			.filter((r) => r.source !== '')
			.map((r) => ({
				source: r.source,
				destination: r.destination ?? '',
				status: r.status.toLowerCase(),
				toMigrate: count(r['total to be migrated items']),
				migrated: count(r['migrated items']),
				notMigrated: count(r['items not migrated']),
				migratedBytes: num(r['migrated bytes']),
				failureReason: (r['task failure reason'] ?? '').slice(0, 1000)
			}))
	};
}

const TRANSIENT =
	/in use|being used|used by another|locked|lock |time[d ]?out|thrott|too many requests|\b429\b|\b503\b|network|connection|temporar|try again|retry|unavailable|busy/i;
const PERMANENT =
	/path|name|invalid|illegal|too (long|large|big)|exceed|size|permission|access (is )?denied|unauthori[sz]ed|forbidden|not supported|unsupported|blocked|virus|malware|not found|does not exist|corrupt|zero.?byte|empty file/i;

/**
 * Ordnet einen Fehler ein: vorübergehend (der nächste Lauf wiederholt ihn) oder dauerhaft
 * (jemand muss etwas ändern). Microsoft nennt die möglichen Werte nicht; deshalb nach
 * Stichwörtern, und was nicht passt, bleibt „unklar“.
 */
export function classifyFailure(category: string, message: string, errorCode = ''): FailureKind {
	const text = `${category} ${message} ${errorCode}`;
	if (TRANSIENT.test(text)) return 'transient';
	if (PERMANENT.test(text)) return 'permanent';
	return 'unknown';
}

/** Liest „ItemFailureReport.csv“: eine Zeile je Datei oder Ordner, der nicht umgezogen ist. */
export function parseFailureReport(csv: string): ParseResult<ItemFailure> {
	const { columns, rows } = csvRecords(csv);
	const nameColumn = columns.includes('item name') ? 'item name' : 'file name';
	for (const need of ['source', nameColumn, 'message']) {
		if (!columns.includes(need)) {
			return {
				ok: false,
				error: `Das ist keine Fehlerliste von Migration Manager: Die Spalte „${need}“ fehlt.`
			};
		}
	}
	return {
		ok: true,
		rows: rows
			.filter((r) => r.source !== '' || r[nameColumn] !== '')
			.map((r) => {
				const category = (r['result category'] ?? '').slice(0, 200);
				const message = r.message.slice(0, 1000);
				const errorCode = (r['error code'] ?? '').slice(0, 100);
				return {
					source: r.source,
					itemName: r[nameColumn],
					category,
					message,
					errorCode,
					kind: classifyFailure(category, message, errorCode)
				};
			})
	};
}

/** accepted: nicht alles umgezogen, aber von der IT-Verwaltung mit Grund hingenommen */
export type TaskVerdict = 'ok' | 'accepted' | 'failed' | 'running' | 'missing';

/** Zählt als umgezogen: Der Bereich kann abgeschlossen werden. */
export const isSettled = (v: TaskVerdict) => v === 'ok' || v === 'accepted';

/**
 * Lässt sich das nicht Umgezogene hinnehmen? Nur, wenn der Bericht sagt, wie viele Dateien
 * fehlen: Eine Aufgabe, die als Ganzes gescheitert ist, nimmt niemand hin.
 */
export function canAccept(t: Pick<TaskSummary, 'status' | 'notMigrated'> | null): boolean {
	return taskVerdict(t) === 'failed' && (t?.notMigrated ?? 0) > 0;
}

/**
 * Urteil über eine Aufgabe aus der Zusammenfassung. Eine Hinnahme gilt nur, solange der Bericht
 * nicht mehr Dateien als nicht umgezogen meldet als damals.
 */
export function taskVerdict(
	t: Pick<TaskSummary, 'status' | 'notMigrated'> | null,
	accepted: { notMigrated: number } | null = null
): TaskVerdict {
	if (!t) return 'missing';
	if (t.status === 'in progress' || t.status === 'not started') return 'running';
	if (t.status === 'success' && (t.notMigrated ?? 0) === 0) return 'ok';
	if (accepted && (t.notMigrated ?? 0) > 0 && (t.notMigrated ?? 0) <= accepted.notMigrated)
		return 'accepted';
	return 'failed';
}

export const MAX_ACCEPT_REASON = 300;

/** Grund für das Hinnehmen: Pflicht, höchstens 300 Zeichen, nur Text. */
export function validateAcceptReason(text: string): string | null {
	const t = text.trim();
	if (t.length < 3) return 'Bitte schreib kurz, warum du das hinnimmst.';
	if (t.length > MAX_ACCEPT_REASON)
		return `Der Grund darf höchstens ${MAX_ACCEPT_REASON} Zeichen lang sein.`;
	return null;
}
