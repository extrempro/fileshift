/**
 * Darstellung von Ordnern und Dateien in der Bereichsansicht: Problemstellen im Namen,
 * Namensvorschläge und der Pfad, wie die Nutzer ihn im Explorer sehen.
 * Reine Funktionen ohne Server-Abhängigkeiten.
 */

/** Ein Stück eines Namens: gewöhnlicher Text, unerlaubtes Zeichen oder Leerzeichen am Rand. */
export interface NamePart {
	text: string;
	kind: 'plain' | 'bad' | 'space';
}

/** Zeichen, die Teams in Namen nicht annimmt */
const BAD = new Set(['"', '*', ':', '<', '>', '?', '\\', '|']);

/**
 * Zerlegt einen Namen in Stücke, damit die Problemstelle markiert werden kann. Unerlaubte
 * Zeichen zählen nur bei der Regel dazu. Leerzeichen werden nur markiert, wo Teams sie ablehnt:
 * am Anfang und am Ende des Namens. Leerzeichen im Namen, auch mehrere hintereinander, sind
 * erlaubt und bleiben unmarkiert.
 */
export function markName(name: string, rule: string): NamePart[] {
	const parts: NamePart[] = [];
	const push = (text: string, kind: NamePart['kind']) => {
		const last = parts[parts.length - 1];
		if (last && last.kind === kind) last.text += text;
		else parts.push({ text, kind });
	};
	const lead = name.length - name.trimStart().length;
	const tail = name.trimEnd().length;
	for (let i = 0; i < name.length; i++) {
		const ch = name[i];
		if (ch === ' ' && (i < lead || i >= tail)) push(ch, 'space');
		else if (rule === 'invalid_char' && BAD.has(ch)) push(ch, 'bad');
		else push(ch, 'plain');
	}
	return parts;
}

/**
 * Vorschlag für einen Namen, den Teams annimmt; leer, wenn es keinen sinnvollen gibt.
 * Unerlaubte Zeichen werden ein Bindestrich, Leerzeichen am Rand fallen weg.
 */
export function nameSuggestion(rule: string, name: string): string {
	let better = '';
	if (rule === 'invalid_char') {
		better = [...name]
			.map((ch) => (BAD.has(ch) ? '-' : ch))
			.join('')
			.replace(/\s*-(\s*-)*\s*/g, (m) => (m.trim().length > 0 && /\s/.test(m) ? ' - ' : '-'))
			.trim();
	} else if (rule === 'leading_trailing_space') {
		better = name.trim();
	}
	return better && better !== name ? better : '';
}

/**
 * Wie viele Zeichen ein Eintrag am neuen Ort braucht und wie viele ihm zustehen: „323 von 315
 * Zeichen“. `relLength` ist der Weg ab dem zugeordneten Ordner samt Dateiname, `prefixLength`
 * der Teil, den der neue Ort in Teams selbst braucht. Leer ohne diese Angaben.
 */
export function lengthBudget(details: unknown, limit: number): string {
	const d = (details ?? {}) as { relLength?: unknown; prefixLength?: unknown };
	if (typeof d.relLength !== 'number' || typeof d.prefixLength !== 'number') return '';
	const room = limit - d.prefixLength;
	return room > 0 ? `${d.relLength} von ${room} Zeichen` : '';
}

/** Ordner und Name eines Pfads; auf der obersten Ebene ist der Ordner leer. */
export function splitPath(path: string): { folder: string; name: string } {
	const i = path.lastIndexOf('/');
	return i < 0 ? { folder: '', name: path } : { folder: path.slice(0, i), name: path.slice(i + 1) };
}

const DRIVE = /^[A-Za-z]:\\?$/;
const UNC = /^\\\\[^\\/]+\\[^\\/]+(\\[^\\/]+)*\\?$/;
const DRIVE_FOLDER = /^[A-Za-z]:(\\[^\\/:*?"<>|]+)+\\?$/;

/**
 * Prüft die Angabe „Pfad für Nutzer“ einer Quelle: ein Laufwerksbuchstabe (auch mit Ordner)
 * oder ein Netzwerkpfad. Leer ist erlaubt. Gibt die Fehlermeldung zurück oder null.
 */
export function validateUserPath(value: string): string | null {
	if (value === '') return null;
	if (value.length > 260) return 'Der Pfad darf höchstens 260 Zeichen lang sein.';
	if (DRIVE.test(value) || DRIVE_FOLDER.test(value) || UNC.test(value)) return null;
	return 'Bitte einen Laufwerksbuchstaben wie S:\\ oder einen Netzwerkpfad wie \\\\server\\freigabe angeben.';
}

/**
 * Der Pfad eines Ordners, wie ihn die Nutzer im Explorer sehen: die Angabe der Quelle plus
 * Ordner, mit umgekehrten Schrägstrichen. Ohne Angabe gibt es keinen (null).
 */
export function userPath(prefix: string | null | undefined, folder: string): string | null {
	const base = (prefix ?? '').trim().replace(/\\+$/, '');
	if (!base) return null;
	const rest = folder.split('/').filter(Boolean).join('\\');
	// „S:“ allein meint den Ordner, der gerade offen ist: Das Laufwerk selbst ist „S:\“
	return rest ? `${base}\\${rest}` : `${base}\\`;
}
