/**
 * Löschen der alten Ordner eines Bereichs, sechs Monate nach dem Stand „abgeschlossen“.
 * fileshift schreibt ein Skript; die IT führt es per SSH auf der NAS aus. Gelöscht wird nur ein
 * Ordner, an dem noch der Verweigern-Eintrag steht, den der Schreibschutz von fileshift gesetzt
 * hat: So trifft das Skript nur Ordner, die umgezogen und gesperrt sind. Hier steht alles ohne
 * Datenbank.
 */
import { isScriptSafePath, shQuote } from './share-move.ts';

/** So lange bleiben die alten Ordner nach „abgeschlossen“ schreibgeschützt stehen. */
export const RETENTION_MONTHS = 6;

/** Ab wann die alten Ordner gelöscht werden dürfen: sechs Monate nach „abgeschlossen“. */
export function purgeDueAt(doneAt: Date | null): Date | null {
	if (!doneAt) return null;
	const d = new Date(doneAt);
	const day = d.getUTCDate();
	d.setUTCDate(1);
	d.setUTCMonth(d.getUTCMonth() + RETENTION_MONTHS);
	// 31.08. + 6 Monate = 28./29.02., nicht 03.03.
	const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
	d.setUTCDate(Math.min(day, last));
	return d;
}

/** Eintrag und Ordner aus dem festgehaltenen Skript des Schreibschutzes. */
export function lockScriptParts(script: string): { entry: string | null; folders: string[] } {
	const unquote = (v: string) => v.slice(1, -1).replaceAll(`'\\''`, `'`);
	const quoted = `'(?:[^']|'\\\\'')*'`;
	let entry: string | null = null;
	const folders: string[] = [];
	for (const line of script.split('\n')) {
		const e = new RegExp(`^ENTRY=(${quoted})$`).exec(line);
		if (e) entry = unquote(e[1]);
		const f = new RegExp(`^folder (${quoted})$`).exec(line);
		if (f) folders.push(unquote(f[1]));
	}
	return { entry, folders };
}

/**
 * Darf das Skript diesen Ordner löschen? Nur ein Ordner mindestens zwei Ebenen unter dem Volume
 * (`/volumeN/<Freigabe>/<Ordner>`), nie eine Freigabe selbst, ohne Steuerzeichen und ohne `..`.
 */
export function isPurgeablePath(path: string): boolean {
	return /^\/volume[0-9]+\/[^/]+\/.+/.test(path) && isScriptSafePath(path.slice(1));
}

export const PURGE_MODES = ['probe', 'delete', 'check'] as const;
export type PurgeMode = (typeof PURGE_MODES)[number];
export const isPurgeMode = (v: unknown): v is PurgeMode =>
	typeof v === 'string' && (PURGE_MODES as readonly string[]).includes(v);

/**
 * Das Skript. „probe“ ändert nichts, „delete“ löscht, „check“ prüft, dass nichts mehr da ist.
 * Am Ende steht „ERGEBNIS <Aufruf> <Kennung> <in Ordnung> <übersprungen> <Fehler>“. Jeder Aufruf
 * lässt sich wiederholen. Ein Ordner, den es nicht mehr gibt, ist in Ordnung (etwa in die neue
 * Ablage verschoben). Ein Ordner ohne den Eintrag des Schreibschutzes wird übersprungen.
 */
export function buildPurgeScript(input: {
	title: string;
	token: string;
	entry: string;
	folders: string[];
}) {
	const lines = [
		'#!/bin/sh',
		`# fileshift: alte Ordner löschen – ${input.title.replace(/\p{Cc}/gu, ' ')}`,
		'# Aufruf auf der NAS:  sudo sh DATEI probe    (zeigt nur, ändert nichts)',
		'#                      sudo sh DATEI delete   (löscht die Ordner)',
		'#                      sudo sh DATEI check    (prüft, dass sie weg sind)',
		'# Gelöscht wird nur ein Ordner, an dem der Schreibschutz von fileshift steht.',
		'# Die letzte Zeile der Ausgabe („ERGEBNIS …“) in fileshift eintragen.',
		'set -u',
		'MODE="${1:-}"',
		`TOKEN=${shQuote(input.token)}`,
		`ENTRY=${shQuote(input.entry)}`,
		'case "$MODE" in',
		'  probe|delete|check) ;;',
		'  *) printf "%s\\n" "Aufruf: sudo sh $0 probe|delete|check"; exit 2 ;;',
		'esac',
		'if [ "$(id -u)" != "0" ]; then echo "Bitte mit sudo starten."; exit 2; fi',
		'ok=0; skipped=0; failed=0',
		'TMP="$(mktemp)" || exit 2',
		'trap \'rm -f "$TMP"\' EXIT',
		'# Steht der Eintrag des Schreibschutzes am Ordner selbst (nicht nur geerbt)?',
		'protected() {',
		'  synoacltool -get "$1" 2>/dev/null | sed -n "s/^[[:space:]]*\\[[0-9]*\\][[:space:]]*\\(.*\\)[[:space:]]*(level:0)[[:space:]]*$/\\1/p" > "$TMP"',
		'  while IFS= read -r line; do',
		'    ace="$(printf "%s" "$line" | sed "s/[[:space:]]*$//")"',
		'    if [ "$ace" = "$ENTRY" ]; then return 0; fi',
		'  done < "$TMP"',
		'  return 1',
		'}',
		'folder() {',
		'  dir="$1"',
		'  case "$dir" in',
		'    /volume[0-9]*/*/*) ;;',
		'    *) failed=$((failed+1)); printf "%s\\n" "UNZULÄSSIG   $dir"; return ;;',
		'  esac',
		'  if [ -L "$dir" ]; then failed=$((failed+1)); printf "%s\\n" "VERKNÜPFUNG  $dir"; return; fi',
		'  if [ ! -e "$dir" ]; then',
		'    ok=$((ok+1))',
		'    if [ "$MODE" = "probe" ]; then printf "%s\\n" "SCHON WEG    $dir"; fi',
		'    return',
		'  fi',
		'  if [ "$MODE" = "check" ]; then failed=$((failed+1)); printf "%s\\n" "NOCH DA      $dir"; return; fi',
		'  if ! protected "$dir"; then',
		'    skipped=$((skipped+1)); printf "%s\\n" "OHNE SCHUTZ  $dir  (wird nicht gelöscht)"',
		'    return',
		'  fi',
		'  case "$MODE" in',
		'    probe)',
		'      printf "%s  %s\\n" "WIRD GELÖSCHT" "$dir"; ok=$((ok+1)) ;;',
		'    delete)',
		'      if rm -rf -- "$dir" && [ ! -e "$dir" ]; then ok=$((ok+1))',
		'      else failed=$((failed+1)); printf "%s\\n" "FEHLER       $dir"; fi ;;',
		'  esac',
		'}',
		''
	];
	for (const f of input.folders) lines.push(`folder ${shQuote(f)}`);
	lines.push(
		'',
		'echo',
		'echo "ERGEBNIS $MODE $TOKEN $ok $skipped $failed"',
		'if [ "$MODE" = "probe" ]; then echo "Probelauf: Es wurde nichts geändert."; fi',
		''
	);
	return { script: lines.join('\n'), count: input.folders.length };
}

export interface PurgeResult {
	mode: PurgeMode;
	token: string;
	ok: number;
	skipped: number;
	failed: number;
}

/** Liest die Zeile „ERGEBNIS …“ aus der Ausgabe des Skripts; null, wenn sie nicht passt. */
export function parsePurgeResult(text: string): PurgeResult | null {
	const m =
		/ERGEBNIS\s+(probe|delete|check)\s+([0-9a-f]{8})\s+(\d{1,9})\s+(\d{1,9})\s+(\d{1,9})\s*$/m.exec(
			text.slice(0, 20000)
		);
	if (!m) return null;
	return {
		mode: m[1] as PurgeMode,
		token: m[2],
		ok: Number(m[3]),
		skipped: Number(m[4]),
		failed: Number(m[5])
	};
}

/** Passt das Ergebnis zur Erwartung? Gründe, warum nicht; leer heißt: in Ordnung. */
export function purgeProblems(
	r: PurgeResult,
	expected: { mode: PurgeMode; token: string; count: number }
): string[] {
	if (r.mode !== expected.mode)
		return [`Das ist das Ergebnis von „${r.mode}“, erwartet wird „${expected.mode}“.`];
	if (r.token !== expected.token)
		return ['Das Ergebnis gehört zu einem anderen Skript. Bitte das aktuelle Skript verwenden.'];
	const problems: string[] = [];
	if (r.ok !== expected.count)
		problems.push(`${r.ok} von ${expected.count} Ordnern sind in Ordnung.`);
	if (r.skipped > 0)
		problems.push(
			`${r.skipped} Ordner ohne den Schreibschutz von fileshift; sie wurden nicht gelöscht. Prüf sie von Hand.`
		);
	if (r.failed > 0)
		problems.push(`${r.failed} Fehler; die Zeilen stehen in der Ausgabe des Skripts.`);
	return problems;
}

export interface PurgeState {
	token: string | null;
	probeAt: Date | null;
	purgedAt: Date | null;
	checkedAt: Date | null;
}

export const PURGE_STEPS = [
	{ nr: 1, label: 'Vorab prüfen' },
	{ nr: 2, label: 'Schnappschuss und Skript' },
	{ nr: 3, label: 'Probelauf' },
	{ nr: 4, label: 'Löschen' },
	{ nr: 5, label: 'Prüfen' }
] as const;

/** Der Schritt, der dran ist; 6 heißt: Die alten Ordner sind gelöscht und das ist geprüft. */
export function currentPurgeStep(s: PurgeState, plan: { problems: number; token: string }): number {
	// Ist schon gelöscht, gilt das festgehaltene Skript, auch wenn sich der Plan ändert
	if (!s.purgedAt) {
		if (plan.problems > 0) return 1;
		if (!s.token || s.token !== plan.token) return 2;
		if (!s.probeAt) return 3;
		return 4;
	}
	return s.checkedAt ? 6 : 5;
}

/** Aufruf, der zu einem Schritt gehört. */
export const PURGE_MODE_OF_STEP: Record<number, PurgeMode> = {
	3: 'probe',
	4: 'delete',
	5: 'check'
};
