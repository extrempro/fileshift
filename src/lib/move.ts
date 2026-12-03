/** Umzug eines Bereichs: Phasen, Termine und Frist (docs/spec.md, Abschnitt 11). Keine Server-Abhängigkeiten. */

export type MovePhase = 'preparation' | 'quiet' | 'cutover' | 'done';

export const MOVE_PHASES: MovePhase[] = ['preparation', 'quiet', 'cutover', 'done'];

export const MOVE_PHASE_LABEL: Record<MovePhase, string> = {
	preparation: 'Vorbereitung',
	quiet: 'Ruhephase',
	cutover: 'Tag des Umzugs',
	done: 'abgeschlossen'
};

/** Was die Phase für die Arbeit auf dem Laufwerk bedeutet. */
export const MOVE_PHASE_MEANING: Record<MovePhase, string> = {
	preparation:
		'Der Bereich stimmt ab und gibt frei. Auf dem Laufwerk ist Umbenennen und Löschen erlaubt.',
	quiet:
		'Die erste Kopie läuft oder ist fertig. Bearbeiten und neu anlegen ja; umbenennen, verschieben und löschen nicht.',
	cutover: 'Die Quelle ist schreibgeschützt, der letzte Lauf findet statt.',
	done: 'Der Umzug des Bereichs ist abgeschlossen.'
};

export const isMovePhase = (v: unknown): v is MovePhase =>
	typeof v === 'string' && (MOVE_PHASES as string[]).includes(v);

/** Aufschlag für Versionen in der Prognose des Speicherbedarfs (docs/spec.md, Abschnitt 11a) */
export const VERSION_SURCHARGE = 0.1;

/** Datum aus einem Formularfeld (JJJJ-MM-TT) als Mitternacht UTC, sonst null. */
export function parseDay(value: string): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
	if (!m) return null;
	const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
	// 31.02. und Ähnliches ablehnen
	return d.getUTCDate() === Number(m[3]) && d.getUTCFullYear() >= 2000 && d.getUTCFullYear() < 2100
		? d
		: null;
}

/** Datum für ein Formularfeld (JJJJ-MM-TT). */
export function dayValue(d: Date | null): string {
	return d ? new Date(d).toISOString().slice(0, 10) : '';
}

/** Datum zum Anzeigen, z. B. „Mo., 15.03.2027“. */
export function formatDay(d: Date | null): string {
	if (!d) return 'noch offen';
	return new Date(d).toLocaleDateString('de-DE', {
		weekday: 'short',
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		timeZone: 'UTC'
	});
}

export const MAX_DUE_NOTE = 300;

/** Liest den Tag des Umzugs aus dem Formular; leer heißt: noch offen. */
export function parseCutoverForm(form: { get(name: string): unknown }): {
	cutoverDate: Date | null;
	error: string | null;
	value: string;
} {
	const value = String(form.get('cutover') ?? '').trim();
	const cutoverDate = value ? parseDay(value) : null;
	return {
		cutoverDate,
		error: value && !cutoverDate ? 'Bitte gib ein gültiges Datum an.' : null,
		value
	};
}

export interface DueState {
	dueDate: Date | null;
	dueFirst: Date | null;
}

const wasExtended = (s: DueState) =>
	!!s.dueDate && !!s.dueFirst && new Date(s.dueFirst).getTime() < new Date(s.dueDate).getTime();

/**
 * Frist setzen oder verlängern. Die erste Frist braucht keinen Grund. Eine spätere Frist
 * ist eine Verlängerung und braucht einen kurzen Grund; eine frühere ist eine Korrektur.
 * Leeres Datum nimmt die Frist zurück.
 */
export function parseDueForm(
	form: { get(name: string): unknown },
	current: DueState
): {
	next: { dueDate: Date | null; dueFirst: Date | null; dueNote: string | null } | null;
	extended: boolean;
	errors: Record<string, string>;
	values: { due: string; note: string };
} {
	const values = {
		due: String(form.get('due') ?? '').trim(),
		note: String(form.get('note') ?? '')
			.replace(/\s+/g, ' ')
			.trim()
			.slice(0, MAX_DUE_NOTE)
	};
	const errors: Record<string, string> = {};
	if (!values.due) {
		return {
			next: { dueDate: null, dueFirst: null, dueNote: null },
			extended: false,
			errors,
			values
		};
	}
	const dueDate = parseDay(values.due);
	if (!dueDate) {
		errors.due = 'Bitte gib ein gültiges Datum an.';
		return { next: null, extended: false, errors, values };
	}
	const extended = !!current.dueDate && dueDate.getTime() > new Date(current.dueDate).getTime();
	if (extended && values.note.length < 3) {
		errors.note = 'Bitte schreib kurz dazu, warum die Frist verlängert wird.';
		return { next: null, extended, errors, values };
	}
	// Die erste Frist bleibt stehen, solange die neue später liegt. Eine Korrektur auf ein
	// früheres Datum als die erste Frist macht dieses Datum zur ersten Frist.
	const first = current.dueFirst ?? current.dueDate;
	const dueFirst =
		first && new Date(first).getTime() < dueDate.getTime() && (extended || wasExtended(current))
			? first
			: dueDate;
	return {
		next: {
			dueDate,
			dueFirst,
			dueNote: extended ? values.note : null
		},
		extended,
		errors,
		values
	};
}

/** Tage bis zur Frist (0 = heute, negativ = überfällig); null ohne Frist. */
export function daysUntil(due: Date | null, today = new Date()): number | null {
	if (!due) return null;
	const day = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
	return Math.round((day(new Date(due)) - day(today)) / 86_400_000);
}

/** Die Frist in Worten: für die Bereichsansicht und die Übersicht. */
export function dueText(
	state: DueState & { released: boolean },
	today = new Date()
): { kind: 'none' | 'ok' | 'soon' | 'overdue' | 'done'; text: string } {
	if (!state.dueDate) return { kind: 'none', text: 'keine Frist' };
	const extended =
		!!state.dueFirst && new Date(state.dueFirst).getTime() < new Date(state.dueDate).getTime();
	const date = formatDay(state.dueDate);
	const base = extended ? `verlängert bis ${date}` : `bis ${date}`;
	if (state.released) return { kind: 'done', text: `Frist ${base} · freigegeben` };
	const days = daysUntil(state.dueDate, today)!;
	if (days < 0)
		return {
			kind: 'overdue',
			text: `Frist ${base} · seit ${-days} ${days === -1 ? 'Tag' : 'Tagen'} überfällig`
		};
	if (days === 0) return { kind: 'soon', text: `Frist ${base} · läuft heute ab` };
	if (days <= 7)
		return { kind: 'soon', text: `Frist ${base} · noch ${days} ${days === 1 ? 'Tag' : 'Tage'}` };
	return { kind: 'ok', text: `Frist ${base}` };
}

/**
 * Speicherbedarf aus den Größen zugeordneter Ordner, ohne doppelt zu zählen:
 * Liegt eine Zeile in einer anderen, zählt ihr Inhalt nur bei ihr selbst.
 * Zeilen, die in die neue Ablage außerhalb von Teams kommen, zählen nicht.
 */
export function forecastBytes(
	rows: { sourceId: string; sourcePath: string; bytes: bigint | null; counts: boolean }[]
): bigint {
	let total = 0n;
	for (const m of rows) {
		if (!m.counts || m.bytes === null) continue;
		let own = m.bytes;
		for (const c of rows) {
			if (c === m || c.sourceId !== m.sourceId || c.bytes === null) continue;
			if (!c.sourcePath.startsWith(m.sourcePath + '/')) continue;
			// nur direkte Kinder abziehen: kein weiterer zugeordneter Ordner dazwischen
			const between = rows.some(
				(x) =>
					x !== m &&
					x !== c &&
					x.sourceId === m.sourceId &&
					x.sourcePath.startsWith(m.sourcePath + '/') &&
					c.sourcePath.startsWith(x.sourcePath + '/')
			);
			if (!between) own -= c.bytes;
		}
		if (own > 0n) total += own;
	}
	return total;
}
