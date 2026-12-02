/** Wellen und Phasen (docs/spec.md, Abschnitt 11). Keine Server-Abhängigkeiten. */

export type WavePhase = 'planning' | 'preparation' | 'quiet' | 'cutover' | 'done';

export const WAVE_PHASES: WavePhase[] = ['planning', 'preparation', 'quiet', 'cutover', 'done'];

export const WAVE_PHASE_LABEL: Record<WavePhase, string> = {
	planning: 'Planung',
	preparation: 'Vorbereitung',
	quiet: 'Ruhephase',
	cutover: 'Stichtag',
	done: 'abgeschlossen'
};

/** Was die Phase für die Arbeit auf dem Laufwerk bedeutet. */
export const WAVE_PHASE_MEANING: Record<WavePhase, string> = {
	planning: 'Die Welle wird zusammengestellt. Für die Bereiche ändert sich nichts.',
	preparation:
		'Die Bereiche stimmen ab und geben frei. Auf dem Laufwerk ist alles erlaubt, auch Aufräumen.',
	quiet:
		'Die Erstkopie läuft oder ist fertig. Bearbeiten und neu anlegen ja; umbenennen, verschieben und löschen möglichst nicht.',
	cutover: 'Die Quelle ist schreibgeschützt, der letzte Lauf findet statt.',
	done: 'Der Umzug der Welle ist abgeschlossen.'
};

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

export interface WaveInput {
	name: string;
	cutoverDate: Date | null;
	dueDate: Date | null;
}

/** Liest und prüft die Angaben zu einer Welle. */
export function parseWaveForm(form: { get(name: string): unknown }): {
	input: WaveInput;
	errors: Record<string, string>;
	values: { name: string; cutover: string; due: string };
} {
	const values = {
		name: String(form.get('name') ?? '').trim(),
		cutover: String(form.get('cutover') ?? '').trim(),
		due: String(form.get('due') ?? '').trim()
	};
	const errors: Record<string, string> = {};
	if (values.name.length < 2 || values.name.length > 80) {
		errors.name = 'Bitte gib einen Namen mit 2 bis 80 Zeichen an.';
	}
	const cutoverDate = values.cutover ? parseDay(values.cutover) : null;
	const dueDate = values.due ? parseDay(values.due) : null;
	if (values.cutover && !cutoverDate) errors.cutover = 'Bitte gib ein gültiges Datum an.';
	if (values.due && !dueDate) errors.due = 'Bitte gib ein gültiges Datum an.';
	if (cutoverDate && dueDate && dueDate > cutoverDate) {
		errors.due = 'Die Frist für die Freigabe muss vor dem Stichtag liegen.';
	}
	return { input: { name: values.name, cutoverDate, dueDate }, errors, values };
}

/**
 * Speicherbedarf aus den Größen zugeordneter Ordner, ohne doppelt zu zählen:
 * Liegt eine Zeile in einer anderen, zählt ihr Inhalt nur bei ihr selbst.
 * Zeilen, die auf der NAS bleiben, zählen nicht.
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
