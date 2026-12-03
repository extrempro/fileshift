/**
 * Dateien, die nicht nach Teams umziehen, kommen in die neue Ablage auf der NAS.
 * fileshift schreibt dafür ein Skript; die IT führt es per SSH auf der NAS aus.
 * Hier steht alles ohne Datenbank: Einstellungen prüfen, Skript bauen, Ergebniszeile lesen.
 */

export type AccountFormat = '' | 'backslash' | 'at';

export interface NasSettings {
	/** Volume der NAS, auf dem Quellen und neue Ablage liegen, z. B. /volume1 */
	volume: string;
	/** Name der Freigabe für die neue Ablage, z. B. sonderdaten */
	share: string;
	/** Wie die NAS Konten der Domäne schreibt: DOMÄNE\name oder name@domäne */
	accountFormat: AccountFormat;
	domain: string;
}

export const NAS_DEFAULTS: NasSettings = { volume: '', share: '', accountFormat: '', domain: '' };

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Liest die Eingaben; unbrauchbare Werte werden zu „nicht gesetzt“. */
export function parseNasSettings(input: Partial<Record<keyof NasSettings, unknown>> | null) {
	const errors: Partial<Record<keyof NasSettings, string>> = {};
	const volume = str(input?.volume).replace(/\/+$/, '');
	const share = str(input?.share);
	const format = str(input?.accountFormat);
	const domain = str(input?.domain);
	if (volume && !/^\/volume\d{1,2}$/.test(volume))
		errors.volume = 'Bitte das Volume in der Form /volume1 angeben.';
	if (share && (!/^[^/\\\p{Cc}'"]{1,80}$/u.test(share) || share === '.' || share === '..'))
		errors.share = 'Bitte nur den Namen der Freigabe angeben, ohne Schrägstriche.';
	if (format && format !== 'backslash' && format !== 'at')
		errors.accountFormat = 'Bitte eine der beiden Schreibweisen wählen.';
	if (domain && !/^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$/.test(domain))
		errors.domain =
			'Bitte nur den Namen der Domäne angeben, zum Beispiel FIRMA-A oder example.com.';
	const settings: NasSettings = {
		volume: errors.volume ? '' : volume,
		share: errors.share ? '' : share,
		accountFormat: errors.accountFormat ? '' : (format as AccountFormat),
		domain: errors.domain ? '' : domain
	};
	return { settings, errors };
}

/** Was in den Einstellungen noch fehlt, in Worten. */
export function missingNasSettings(s: NasSettings): string[] {
	const missing: string[] = [];
	if (!s.volume) missing.push('Volume der NAS');
	if (!s.share) missing.push('Name der Freigabe für die neue Ablage');
	if (!s.accountFormat) missing.push('Schreibweise der Konten');
	if (!s.domain) missing.push('Name der Domäne');
	return missing;
}

/** Der Pfad einer Quelle auf der NAS: aus \\server\freigabe\ordner wird /volume1/freigabe/ordner. */
export function nasPathOfUnc(volume: string, uncPath: string): string | null {
	const parts = uncPath.replace(/^\\\\/, '').split('\\').slice(1);
	if (!volume || parts.length === 0 || parts.some((p) => !p || p === '.' || p === '..'))
		return null;
	return `${volume}/${parts.join('/')}`;
}

/** Ordnername eines Bereichs in der neuen Ablage. */
export function areaFolderName(name: string): string {
	const clean = name
		.replace(/[\p{Cc}/\\:*?"<>|']/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/[. ]+$/, '');
	return clean.slice(0, 80).trim() || 'Bereich';
}

/** Ein Wert in einfachen Anführungszeichen für die Shell. */
export function shQuote(value: string): string {
	return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Namen, die das Skript nicht sicher schreiben kann: Steuerzeichen (auch Zeilenumbruch) oder „..“. */
export function isScriptSafePath(path: string): boolean {
	return (
		path.length > 0 &&
		!/\p{Cc}/u.test(path) &&
		!path.split('/').some((s) => s === '' || s === '.' || s === '..')
	);
}

export type ShareRightKind = 'read' | 'change';

/** Rechte in der Schreibweise von synoacltool. */
export const ACL_PERMS: Record<ShareRightKind, string> = {
	read: 'r-x---a-R-c--',
	change: 'rwxpdDaARWc--'
};

/** Ein Konto der Domäne in der Schreibweise der NAS; null, wenn der Name nicht passt. */
export function aclAccount(format: AccountFormat, domain: string, sam: string): string | null {
	if (!format || !domain || !/^[A-Za-z0-9._$-]{1,64}$/.test(sam)) return null;
	return format === 'backslash' ? `${domain}\\${sam}` : `${sam}@${domain}`;
}

export interface MoveItem {
	/** Voller Pfad auf der NAS */
	from: string;
	to: string;
}

export interface MoveArea {
	name: string;
	/** Ordner des Bereichs in der neuen Ablage, voller Pfad auf der NAS */
	folder: string;
	rights: { account: string; right: ShareRightKind }[];
	/** Text der Liesmich-Datei */
	readme: string;
	items: MoveItem[];
}

export const MOVE_MODES = ['probe', 'run', 'check'] as const;
export type MoveMode = (typeof MOVE_MODES)[number];

export const README_NAME = '_LIESMICH.txt';

/**
 * Das Skript für die NAS. Es kennt drei Aufrufe: „probe“ ändert nichts und zeigt nur,
 * „run“ verschiebt und setzt die Rechte, „check“ prüft danach. Am Ende steht immer eine
 * Zeile „ERGEBNIS …“, die in fileshift eingetragen wird. Ein zweiter Lauf von „run“
 * überspringt, was schon verschoben ist.
 */
export function buildMoveScript(input: { waveName: string; token: string; areas: MoveArea[] }) {
	const { token, areas } = input;
	const lines: string[] = [
		'#!/bin/sh',
		`# fileshift: Dateien in die neue Ablage verschieben – ${input.waveName.replace(/\p{Cc}/gu, ' ')}`,
		'# Aufruf auf der NAS:  sudo sh DATEI probe   (zeigt nur, ändert nichts)',
		'#                      sudo sh DATEI run     (verschiebt, setzt Rechte)',
		'#                      sudo sh DATEI check   (prüft das Ergebnis)',
		'# Die letzte Zeile der Ausgabe („ERGEBNIS …“) in fileshift eintragen.',
		'set -u',
		'MODE="${1:-}"',
		`TOKEN=${shQuote(token)}`,
		'case "$MODE" in',
		'  probe|run|check) ;;',
		'  *) printf "%s\\n" "Aufruf: sudo sh $0 probe|run|check"; exit 2 ;;',
		'esac',
		'if [ "$(id -u)" != "0" ]; then echo "Bitte mit sudo starten."; exit 2; fi',
		'ok=0; missing=0; blocked=0; failed=0; rights=0',
		'there() { [ -e "$1" ] || [ -L "$1" ]; }',
		'move() {',
		'  src="$1"; dst="$2"',
		'  case "$MODE" in',
		'    probe)',
		'      if ! there "$src"; then missing=$((missing+1)); printf "%s\\n" "FEHLT        $src"',
		'      elif there "$dst"; then blocked=$((blocked+1)); printf "%s\\n" "ZIEL BELEGT  $dst"',
		'      else ok=$((ok+1)); fi ;;',
		'    run)',
		'      if there "$dst" && ! there "$src"; then ok=$((ok+1)); return; fi',
		'      if ! there "$src"; then missing=$((missing+1)); printf "%s\\n" "FEHLT        $src"; return; fi',
		'      if there "$dst"; then blocked=$((blocked+1)); printf "%s\\n" "ZIEL BELEGT  $dst"; return; fi',
		'      if mkdir -p "$(dirname "$dst")" && mv -n "$src" "$dst" && ! there "$src"; then ok=$((ok+1))',
		'      else failed=$((failed+1)); printf "%s\\n" "FEHLER       $src"; fi ;;',
		'    check)',
		'      if there "$dst" && ! there "$src"; then ok=$((ok+1))',
		'      elif there "$src"; then missing=$((missing+1)); printf "%s\\n" "NOCH IN DER QUELLE  $src"',
		'      else failed=$((failed+1)); printf "%s\\n" "NIRGENDS     $dst"; fi ;;',
		'  esac',
		'}',
		'area() {',
		'  if [ "$MODE" = "run" ]; then mkdir -p "$1" || { printf "%s\\n" "FEHLER       $1"; failed=$((failed+1)); }; fi',
		'}',
		'right() {',
		'  dir="$1"; who="$2"; perms="$3"',
		'  case "$MODE" in',
		'    probe) printf "%s\\n" "RECHT        $who  $perms  $dir" ;;',
		'    run)',
		'      if synoacltool -get "$dir" 2>/dev/null | grep -F -q "$who:allow:$perms"; then rights=$((rights+1))',
		'      elif synoacltool -add "$dir" "$who:allow:$perms:fd--" >/dev/null; then rights=$((rights+1))',
		'      else failed=$((failed+1)); printf "%s\\n" "RECHT FEHLER $who  $dir"; fi ;;',
		'    check)',
		'      if synoacltool -get "$dir" 2>/dev/null | grep -F -q "$who:allow:$perms"; then rights=$((rights+1))',
		'      else failed=$((failed+1)); printf "%s\\n" "RECHT FEHLT  $who  $dir"; fi ;;',
		'  esac',
		'}',
		''
	];
	let count = 0;
	let rightCount = 0;
	areas.forEach((a, i) => {
		lines.push(`# Bereich: ${a.name.replace(/\p{Cc}/gu, ' ')}`);
		lines.push(`area ${shQuote(a.folder)}`);
		for (const r of a.rights) {
			lines.push(
				`right ${shQuote(a.folder)} ${shQuote(`user:${r.account}`)} ${ACL_PERMS[r.right]}`
			);
			rightCount++;
		}
		const readme = `${a.folder}/${README_NAME}`;
		const mark = `FILESHIFT_LIESMICH_${i}`;
		lines.push(`if [ "$MODE" = "run" ] && ! there ${shQuote(readme)}; then`);
		lines.push(`cat > ${shQuote(readme)} <<'${mark}'`);
		// Eine Zeile, die wie die Endmarke aussieht, darf im Text nicht vorkommen
		lines.push(
			...a.readme
				.replace(/\r/g, '')
				.split('\n')
				.map((l) => (l.startsWith('FILESHIFT_LIESMICH_') ? ` ${l}` : l))
		);
		lines.push(mark, 'fi');
		for (const item of a.items) {
			lines.push(`move ${shQuote(item.from)} ${shQuote(item.to)}`);
			count++;
		}
		lines.push('');
	});
	lines.push(
		'echo',
		'echo "ERGEBNIS $MODE $TOKEN $ok $missing $blocked $failed $rights"',
		'if [ "$MODE" = "probe" ]; then echo "Probelauf: Es wurde nichts geändert."; fi',
		''
	);
	return { script: lines.join('\n'), count, rights: rightCount };
}

export interface MoveResult {
	mode: MoveMode;
	token: string;
	ok: number;
	missing: number;
	blocked: number;
	failed: number;
	rights: number;
}

/** Liest die Zeile „ERGEBNIS …“ aus der Ausgabe des Skripts; null, wenn sie nicht passt. */
export function parseResultLine(text: string): MoveResult | null {
	const m =
		/ERGEBNIS\s+(probe|run|check)\s+([0-9a-f]{8})\s+(\d{1,9})\s+(\d{1,9})\s+(\d{1,9})\s+(\d{1,9})\s+(\d{1,9})\s*$/m.exec(
			text.slice(0, 20000)
		);
	if (!m) return null;
	const n = (i: number) => Number(m[i]);
	return {
		mode: m[1] as MoveMode,
		token: m[2],
		ok: n(3),
		missing: n(4),
		blocked: n(5),
		failed: n(6),
		rights: n(7)
	};
}

/**
 * Passt das Ergebnis zur Erwartung? Gibt die Gründe zurück, warum nicht; leer heißt: in Ordnung.
 * Im Probelauf werden keine Rechte gezählt.
 */
export function resultProblems(
	r: MoveResult,
	expected: { mode: MoveMode; token: string; count: number; rights: number }
): string[] {
	const problems: string[] = [];
	if (r.mode !== expected.mode)
		problems.push(`Das ist das Ergebnis von „${r.mode}“, erwartet wird „${expected.mode}“.`);
	if (r.token !== expected.token)
		problems.push(
			'Das Ergebnis gehört zu einem anderen Skript. Bitte das aktuelle Skript verwenden.'
		);
	if (problems.length > 0) return problems;
	if (r.ok !== expected.count)
		problems.push(`${r.ok} von ${expected.count} Einträgen sind in Ordnung.`);
	if (r.missing > 0)
		problems.push(
			r.mode === 'check'
				? `${r.missing} Einträge liegen noch in der Quelle.`
				: `${r.missing} Einträge fehlen in der Quelle.`
		);
	if (r.blocked > 0) problems.push(`Bei ${r.blocked} Einträgen gibt es am Ziel schon etwas.`);
	if (r.failed > 0)
		problems.push(`${r.failed} Fehler; die Zeilen stehen in der Ausgabe des Skripts.`);
	if (r.mode !== 'probe' && r.rights !== expected.rights)
		problems.push(`${r.rights} von ${expected.rights} Rechten sind gesetzt.`);
	return problems;
}

/** Die Schritte der Seite „Neue Ablage – Schritt für Schritt“. */
export const MOVE_STEPS = [
	{ nr: 1, label: 'Vorab prüfen' },
	{ nr: 2, label: 'Snapshot anlegen' },
	{ nr: 3, label: 'Skript auf die NAS bringen' },
	{ nr: 4, label: 'Probelauf' },
	{ nr: 5, label: 'Verschieben' },
	{ nr: 6, label: 'Ergebnis prüfen' },
	{ nr: 7, label: 'Abschluss' }
] as const;

export interface MoveState {
	snapshotAt: Date | null;
	/** Kennung des Skripts, das heruntergeladen wurde */
	token: string | null;
	probeAt: Date | null;
	runAt: Date | null;
	checkAt: Date | null;
	doneAt: Date | null;
}

/**
 * Der Schritt, der als nächster dran ist (1 bis 7; 8 heißt: alles erledigt).
 * Das Skript wird in Schritt 3 festgehalten. Ändert sich die Liste, bevor verschoben wurde,
 * geht es zurück zu Schritt 3; nach dem Verschieben gilt das festgehaltene Skript weiter.
 */
export function currentMoveStep(
	state: MoveState,
	plan: { problems: number; token: string }
): number {
	if (state.doneAt) return 8;
	if (!state.runAt) {
		if (plan.problems > 0) return 1;
		if (!state.snapshotAt) return 2;
		if (!state.token || state.token !== plan.token) return 3;
		if (!state.probeAt) return 4;
		return 5;
	}
	return state.checkAt ? 7 : 6;
}
