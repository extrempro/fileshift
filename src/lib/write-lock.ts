/**
 * Schreibschutz der alten Ordner am Tag des Umzugs. fileshift schreibt ein Skript; die IT
 * führt es per SSH auf der NAS aus. Es setzt an jedem Ordner des Bereichs einen Eintrag
 * „Schreiben verweigern“ (vererbt nach unten) und nimmt ihn später wieder weg. Die vorhandenen
 * Rechte bleiben unangetastet. Hier steht alles ohne Datenbank.
 */
import { shQuote } from './share-move.ts';

export { parseLockPrincipal } from './share-move.ts';

/** Verweigert: Daten schreiben, anhängen, löschen, Attribute schreiben, Rechte ändern, Besitz übernehmen. */
export const DENY_PERMS = '-w-pdD-A-W-Co';

export const LOCK_MODES = ['probe', 'lock', 'check', 'unlock'] as const;
export type LockMode = (typeof LOCK_MODES)[number];
export const isLockMode = (v: unknown): v is LockMode =>
	typeof v === 'string' && (LOCK_MODES as readonly string[]).includes(v);

/**
 * Das Skript. „probe“ ändert nichts, „lock“ setzt den Eintrag, „check“ prüft ihn, „unlock“
 * entfernt ihn wieder. Am Ende steht „ERGEBNIS <Aufruf> <Kennung> <in Ordnung> <fehlt> <Fehler>“.
 * Jeder Aufruf lässt sich wiederholen.
 */
export function buildLockScript(input: {
	title: string;
	token: string;
	principal: string;
	folders: string[];
}) {
	const entry = `${input.principal}:deny:${DENY_PERMS}:fd--`;
	const lines = [
		'#!/bin/sh',
		`# fileshift: Schreibschutz der alten Ordner – ${input.title.replace(/\p{Cc}/gu, ' ')}`,
		'# Aufruf auf der NAS:  sudo sh DATEI probe    (zeigt nur, ändert nichts)',
		'#                      sudo sh DATEI lock     (setzt den Schreibschutz)',
		'#                      sudo sh DATEI check    (prüft ihn)',
		'#                      sudo sh DATEI unlock   (nimmt ihn wieder weg)',
		'# Die letzte Zeile der Ausgabe („ERGEBNIS …“) in fileshift eintragen.',
		'set -u',
		'MODE="${1:-}"',
		`TOKEN=${shQuote(input.token)}`,
		`ENTRY=${shQuote(entry)}`,
		'case "$MODE" in',
		'  probe|lock|check|unlock) ;;',
		'  *) printf "%s\\n" "Aufruf: sudo sh $0 probe|lock|check|unlock"; exit 2 ;;',
		'esac',
		'if [ "$(id -u)" != "0" ]; then echo "Bitte mit sudo starten."; exit 2; fi',
		'ok=0; missing=0; failed=0',
		'TMP="$(mktemp)" || exit 2',
		'trap \'rm -f "$TMP"\' EXIT',
		'# Nummer des eigenen Eintrags am Ordner (nur ein dort gesetzter, kein geerbter); leer, wenn es keinen gibt',
		'index() {',
		'  synoacltool -get "$1" 2>/dev/null | sed -n "s/^[[:space:]]*\\[\\([0-9]*\\)\\][[:space:]]*\\(.*\\)[[:space:]]*(level:0)[[:space:]]*$/\\1 \\2/p" > "$TMP"',
		'  while IFS= read -r line; do',
		'    ace="$(printf "%s" "${line#* }" | sed "s/[[:space:]]*$//")"',
		'    if [ "$ace" = "$ENTRY" ]; then printf "%s\\n" "${line%% *}"; return 0; fi',
		'  done < "$TMP"',
		'  return 1',
		'}',
		'folder() {',
		'  dir="$1"',
		'  if [ ! -d "$dir" ]; then',
		'    # Beim Aufheben ist ein Ordner, den es nicht mehr gibt, in Ordnung (er ist umgezogen)',
		'    if [ "$MODE" = "unlock" ]; then ok=$((ok+1)); else missing=$((missing+1)); printf "%s\\n" "FEHLT        $dir"; fi',
		'    return',
		'  fi',
		'  case "$MODE" in',
		'    probe)',
		'      if index "$dir" >/dev/null; then printf "%s\\n" "SCHON GESCHÜTZT  $dir"; else printf "%s\\n" "WIRD GESCHÜTZT   $dir"; fi',
		'      ok=$((ok+1)) ;;',
		'    lock)',
		'      if index "$dir" >/dev/null; then ok=$((ok+1))',
		'      elif synoacltool -add "$dir" "$ENTRY" >/dev/null && index "$dir" >/dev/null; then ok=$((ok+1))',
		'      else failed=$((failed+1)); printf "%s\\n" "FEHLER       $dir"; fi ;;',
		'    check)',
		'      if index "$dir" >/dev/null; then ok=$((ok+1))',
		'      else failed=$((failed+1)); printf "%s\\n" "NICHT GESCHÜTZT  $dir"; fi ;;',
		'    unlock)',
		'      n=0',
		'      while i="$(index "$dir")" && [ "$n" -lt 20 ]; do',
		'        synoacltool -del "$dir" "$i" >/dev/null || break',
		'        n=$((n+1))',
		'      done',
		'      if index "$dir" >/dev/null; then failed=$((failed+1)); printf "%s\\n" "FEHLER       $dir"',
		'      else ok=$((ok+1)); fi ;;',
		'  esac',
		'}',
		''
	];
	for (const f of input.folders) lines.push(`folder ${shQuote(f)}`);
	lines.push(
		'',
		'echo',
		'echo "ERGEBNIS $MODE $TOKEN $ok $missing $failed"',
		'if [ "$MODE" = "probe" ]; then echo "Probelauf: Es wurde nichts geändert."; fi',
		''
	);
	return { script: lines.join('\n'), count: input.folders.length, entry };
}

export interface LockResult {
	mode: LockMode;
	token: string;
	ok: number;
	missing: number;
	failed: number;
}

/** Liest die Zeile „ERGEBNIS …“ aus der Ausgabe des Skripts; null, wenn sie nicht passt. */
export function parseLockResult(text: string): LockResult | null {
	const m =
		/ERGEBNIS\s+(probe|lock|check|unlock)\s+([0-9a-f]{8})\s+(\d{1,9})\s+(\d{1,9})\s+(\d{1,9})\s*$/m.exec(
			text.slice(0, 20000)
		);
	if (!m) return null;
	return {
		mode: m[1] as LockMode,
		token: m[2],
		ok: Number(m[3]),
		missing: Number(m[4]),
		failed: Number(m[5])
	};
}

/** Passt das Ergebnis zur Erwartung? Gründe, warum nicht; leer heißt: in Ordnung. */
export function lockProblems(
	r: LockResult,
	expected: { mode: LockMode; token: string; count: number }
): string[] {
	if (r.mode !== expected.mode)
		return [`Das ist das Ergebnis von „${r.mode}“, erwartet wird „${expected.mode}“.`];
	if (r.token !== expected.token)
		return ['Das Ergebnis gehört zu einem anderen Skript. Bitte das aktuelle Skript verwenden.'];
	const problems: string[] = [];
	if (r.ok !== expected.count)
		problems.push(`${r.ok} von ${expected.count} Ordnern sind in Ordnung.`);
	if (r.missing > 0) problems.push(`${r.missing} Ordner gibt es auf der NAS nicht.`);
	if (r.failed > 0)
		problems.push(`${r.failed} Fehler; die Zeilen stehen in der Ausgabe des Skripts.`);
	return problems;
}

export interface LockState {
	token: string | null;
	probeAt: Date | null;
	lockedAt: Date | null;
	checkedAt: Date | null;
}

export const LOCK_STEPS = [
	{ nr: 1, label: 'Vorab prüfen' },
	{ nr: 2, label: 'Skript auf die NAS bringen' },
	{ nr: 3, label: 'Probelauf' },
	{ nr: 4, label: 'Schreibschutz setzen' },
	{ nr: 5, label: 'Prüfen' }
] as const;

/** Der Schritt, der dran ist; 6 heißt: Der Schreibschutz steht und ist geprüft. */
export function currentLockStep(s: LockState, plan: { problems: number; token: string }): number {
	// Steht der Schutz schon, gilt das festgehaltene Skript, auch wenn sich der Plan ändert
	if (!s.lockedAt) {
		if (plan.problems > 0) return 1;
		if (!s.token || s.token !== plan.token) return 2;
		if (!s.probeAt) return 3;
		return 4;
	}
	return s.checkedAt ? 6 : 5;
}

/** Aufruf, der zu einem Schritt gehört. */
export const LOCK_MODE_OF_STEP: Record<number, LockMode> = { 3: 'probe', 4: 'lock', 5: 'check' };
