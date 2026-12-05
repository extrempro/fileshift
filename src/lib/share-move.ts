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
	/** Muster für die Namen der beiden Gruppen je Bereich, mit {bereich} und {recht} */
	groupPattern: string;
	/**
	 * Weitere Einträge an jedem Bereichsordner, je Zeile „user|group:Name Recht“, zum Beispiel
	 * die Administratoren mit „voll“. Der Bereichsordner erbt nichts von oben; was hier nicht
	 * steht, hat keinen Zugriff.
	 */
	extraEntries: string;
	/** Wem am Tag des Umzugs das Schreiben in den alten Ordnern verweigert wird, z. B. group:FIRMA-A\\Domain Users */
	lockPrincipal: string;
}

export const GROUP_PATTERN_DEFAULT = 'fs-ablage-{bereich}-{recht}';

export const NAS_DEFAULTS: NasSettings = {
	volume: '',
	share: '',
	accountFormat: '',
	domain: '',
	groupPattern: GROUP_PATTERN_DEFAULT,
	extraEntries: '',
	lockPrincipal: ''
};

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export type ShareRightKind = 'read' | 'change';
/** Rechte an einem Ordner der neuen Ablage; „full“ nur für die weiteren Einträge (Verwaltung). */
export type AclRight = ShareRightKind | 'full';

const EXTRA_RIGHT: Record<string, AclRight> = {
	voll: 'full',
	lesen: 'read',
	aendern: 'change',
	ändern: 'change'
};
export const MAX_EXTRA_ENTRIES = 10;

/** Wem verweigert wird, in der Schreibweise von synoacltool: „group:FIRMA-A\\Domain Users“. */
export function parseLockPrincipal(input: unknown): { value: string; error: string | null } {
	const text = typeof input === 'string' ? input.trim() : '';
	if (!text) return { value: '', error: null };
	if (!/^(user|group):[^:'"\p{Cc}]{1,120}$/u.test(text))
		return {
			value: '',
			error: 'Bitte in der Form „group:Name“ angeben, zum Beispiel group:FIRMA-A\\Domain Users.'
		};
	return { value: text, error: null };
}

/**
 * Liest die weiteren Einträge: je Zeile „group:FIRMA-A\Domain Admins voll“. Der Name darf
 * Leerzeichen enthalten, aber keinen Doppelpunkt, keine Anführungszeichen und keine Steuerzeichen.
 */
export function parseExtraEntries(text: string): {
	entries: { principal: string; right: AclRight }[];
	errors: string[];
} {
	const entries: { principal: string; right: AclRight }[] = [];
	const errors: string[] = [];
	const lines = text
		.replace(/\r/g, '')
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean);
	if (lines.length > MAX_EXTRA_ENTRIES) errors.push(`Höchstens ${MAX_EXTRA_ENTRIES} Einträge.`);
	for (const line of lines.slice(0, MAX_EXTRA_ENTRIES)) {
		const m = /^(user|group):([^:'"\p{Cc}]{1,120}?)\s+(voll|lesen|aendern|ändern)$/u.exec(line);
		if (!m) {
			errors.push(`„${line.slice(0, 60)}“ passt nicht zur Form „group:Name voll“.`);
			continue;
		}
		const principal = `${m[1]}:${m[2].trim()}`;
		if (entries.some((e) => e.principal.toLowerCase() === principal.toLowerCase())) {
			errors.push(`„${principal}“ steht mehrfach da.`);
			continue;
		}
		entries.push({ principal, right: EXTRA_RIGHT[m[3]] });
	}
	return { entries, errors };
}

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
	const pattern = str(input?.groupPattern) || GROUP_PATTERN_DEFAULT;
	if (
		!/^[A-Za-z0-9._{}-]{1,60}$/.test(pattern) ||
		!pattern.includes('{bereich}') ||
		!pattern.includes('{recht}') ||
		/[{}]/.test(pattern.replace('{bereich}', '').replace('{recht}', ''))
	)
		errors.groupPattern =
			'Das Muster braucht {bereich} und {recht}; sonst sind nur Buchstaben, Ziffern, Punkt, Binde- und Unterstrich erlaubt.';
	const extraText = typeof input?.extraEntries === 'string' ? input.extraEntries : '';
	const extra = parseExtraEntries(extraText);
	if (extra.errors.length > 0) errors.extraEntries = extra.errors.join(' ');
	const lock = parseLockPrincipal(input?.lockPrincipal);
	if (lock.error) errors.lockPrincipal = lock.error;
	const settings: NasSettings = {
		volume: errors.volume ? '' : volume,
		share: errors.share ? '' : share,
		accountFormat: errors.accountFormat ? '' : (format as AccountFormat),
		domain: errors.domain ? '' : domain,
		groupPattern: errors.groupPattern ? GROUP_PATTERN_DEFAULT : pattern,
		// In gleicher Form zurück, wie sie gelesen werden
		extraEntries: extra.entries
			.map(
				(e) =>
					`${e.principal} ${e.right === 'full' ? 'voll' : e.right === 'read' ? 'lesen' : 'aendern'}`
			)
			.join('\n'),
		lockPrincipal: lock.value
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
	// Der Bereichsordner erbt nichts: Ohne Eintrag mit Vollzugriff käme die Verwaltung nicht mehr heran
	if (!parseExtraEntries(s.extraEntries).entries.some((e) => e.right === 'full'))
		missing.push('mindestens ein weiterer Eintrag mit „voll“ (zum Beispiel die Administratoren)');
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

/** Rechte in der Schreibweise von synoacltool. */
export const ACL_PERMS: Record<AclRight, string> = {
	read: 'r-x---a-R-c--',
	change: 'rwxpdDaARWc--',
	full: 'rwxpdDaARWcCo'
};

/** Der Bereichsname als Teil eines Gruppennamens: klein, ohne Umlaute und Sonderzeichen. */
export function groupSlug(area: string): string {
	const map: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
	return area
		.toLowerCase()
		.replace(/[äöüß]/g, (c) => map[c])
		.normalize('NFD')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40)
		.replace(/-+$/, '');
}

export const RIGHT_WORD: Record<ShareRightKind, string> = { read: 'lesen', change: 'aendern' };

/** Name der Gruppe eines Bereichs für ein Recht; null, wenn aus dem Bereichsnamen nichts Brauchbares wird. */
export function groupName(pattern: string, area: string, right: ShareRightKind): string | null {
	const slug = groupSlug(area);
	if (!slug) return null;
	const name = pattern.replace('{bereich}', slug).replace('{recht}', RIGHT_WORD[right]);
	return /^[A-Za-z0-9._-]{1,64}$/.test(name) ? name : null;
}

/**
 * Wert für PowerShell in einfachen Anführungszeichen. PowerShell liest auch die typografischen
 * Zeichen ‘ ’ ‚ ‛ als einfaches Anführungszeichen: Jedes davon wird zum verdoppelten geraden
 * Zeichen. Steuerzeichen (auch Zeilenumbrüche) werden zu Leerzeichen, damit ein Wert nie eine
 * Zeile beendet.
 */
export function psQuote(v: string): string {
	let out = '';
	for (const ch of v) {
		const c = ch.codePointAt(0)!;
		if (c < 0x20 || c === 0x7f || c === 0x85 || c === 0x2028 || c === 0x2029) out += ' ';
		else if (ch === "'" || (c >= 0x2018 && c <= 0x201b)) out += "''";
		else out += ch;
	}
	return `'${out}'`;
}

/** PowerShell-Zeilen, mit denen die IT die Gruppen im AD anlegen und befüllen kann. */
export function groupPowerShell(
	groups: { name: string; description: string; members: string[] }[]
) {
	return groups
		.flatMap((g) => [
			`New-ADGroup -Name ${psQuote(g.name)} -SamAccountName ${psQuote(g.name)} -GroupScope Global -GroupCategory Security -Description ${psQuote(g.description)}`,
			...(g.members.length > 0
				? [
						`Add-ADGroupMember -Identity ${psQuote(g.name)} -Members ${g.members.map(psQuote).join(', ')}`
					]
				: [])
		])
		.join('\n');
}

/** Ein Konto oder eine Gruppe der Domäne in der Schreibweise der NAS; null, wenn der Name nicht passt. */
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
	/** Wem der Ordner gehört: Einträge wie group:FIRMA-A\\name */
	rights: { principal: string; right: AclRight }[];
	/** Text der Liesmich-Datei */
	readme: string;
	items: MoveItem[];
}

export const MOVE_MODES = ['probe', 'run', 'check'] as const;
export type MoveMode = (typeof MOVE_MODES)[number];

export const README_NAME = '_LIESMICH.txt';

/**
 * Das Skript für die NAS. Es kennt drei Aufrufe: „probe“ ändert nichts und zeigt nur,
 * „run“ verschiebt und setzt die Rechte, „check“ prüft danach.
 *
 * Rechte (an einer NAS geprüft, DSM 7): Der Bereichsordner erbt nichts von oben
 * (`-del-archive … is_inherit` entfernt die geerbten Einträge) und bekommt nur die genannten
 * Einträge. Verschobene Ordner und Dateien verlieren mitgebrachte eigene Einträge
 * (`-enforce-inherit` wirkt nur auf den einen Pfad, deshalb über `find` auf jeden) und erben
 * danach nur noch vom Bereichsordner. Am Ende steht immer eine
 * Zeile „ERGEBNIS …“, die in fileshift eingetragen wird. Ein zweiter Lauf von „run“
 * überspringt, was schon verschoben ist.
 */
export function buildMoveScript(input: { title: string; token: string; areas: MoveArea[] }) {
	const { token, areas } = input;
	const lines: string[] = [
		'#!/bin/sh',
		`# fileshift: Dateien in die neue Ablage verschieben – ${input.title.replace(/\p{Cc}/gu, ' ')}`,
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
		'TMP="$(mktemp)" || exit 2',
		'trap \'rm -f "$TMP"\' EXIT',
		'there() { [ -e "$1" ] || [ -L "$1" ]; }',
		'# Mitgebrachte eigene Rechte entfernen: Alles unter dem Pfad erbt nur noch von oben',
		'inherit() {',
		'  bad="$(find "$1" ! -type l ! -exec sh -c \'synoacltool -enforce-inherit "$1" >/dev/null 2>&1\' _ {} \\; -print 2>/dev/null | head -n 3)"',
		'  if [ -n "$bad" ]; then failed=$((failed+1)); printf "%s\\n" "RECHTE FEHLER $bad"; fi',
		'}',
		'# Prüfen, dass unter dem Pfad nichts mehr eigene Rechte hat',
		'inherited() {',
		'  bad="$(find "$1" ! -type l -exec sh -c \'synoacltool -get "$1" 2>/dev/null | grep -q "(level:0)"\' _ {} \\; -print 2>/dev/null | head -n 3)"',
		'  if [ -n "$bad" ]; then failed=$((failed+1)); printf "%s\\n" "EIGENE RECHTE $bad"; fi',
		'}',
		'move() {',
		'  src="$1"; dst="$2"',
		'  case "$MODE" in',
		'    probe)',
		'      if ! there "$src"; then missing=$((missing+1)); printf "%s\\n" "FEHLT        $src"',
		'      elif there "$dst"; then blocked=$((blocked+1)); printf "%s\\n" "ZIEL BELEGT  $dst"',
		'      else ok=$((ok+1)); fi ;;',
		'    run)',
		'      if there "$dst" && ! there "$src"; then ok=$((ok+1)); inherit "$dst"; return; fi',
		'      if ! there "$src"; then missing=$((missing+1)); printf "%s\\n" "FEHLT        $src"; return; fi',
		'      if there "$dst"; then blocked=$((blocked+1)); printf "%s\\n" "ZIEL BELEGT  $dst"; return; fi',
		'      if mkdir -p "$(dirname "$dst")" && mv -n "$src" "$dst" && ! there "$src"; then ok=$((ok+1)); inherit "$dst"',
		'      else failed=$((failed+1)); printf "%s\\n" "FEHLER       $src"; fi ;;',
		'    check)',
		'      if there "$dst" && ! there "$src"; then ok=$((ok+1)); inherited "$dst"',
		'      elif there "$src"; then missing=$((missing+1)); printf "%s\\n" "NOCH IN DER QUELLE  $src"',
		'      else failed=$((failed+1)); printf "%s\\n" "NIRGENDS     $dst"; fi ;;',
		'  esac',
		'}',
		'# Bereichsordner anlegen; er erbt nichts von oben',
		'area() {',
		'  [ "$MODE" = "run" ] || return 0',
		'  mkdir -p "$1" || { printf "%s\\n" "FEHLER       $1"; failed=$((failed+1)); return; }',
		'  if synoacltool -get "$1" 2>/dev/null | grep -q "^Archive:.*is_inherit"; then',
		'    synoacltool -del-archive "$1" is_inherit >/dev/null || { printf "%s\\n" "VERERBUNG FEHLER $1"; failed=$((failed+1)); }',
		'  fi',
		'}',
		'# Prüfen: Der Bereichsordner erbt nichts und hat nur die genannten Einträge',
		'only() {',
		'  [ "$MODE" = "check" ] || return 0',
		'  dir="$1"; shift',
		'  synoacltool -get "$dir" > "$TMP" 2>/dev/null',
		'  if grep -q "^Archive:.*is_inherit" "$TMP"; then failed=$((failed+1)); printf "%s\\n" "ERBT NOCH    $dir"; fi',
		'  sed -n "s/^[[:space:]]*\\[[0-9]*\\][[:space:]]*\\(.*\\)[[:space:]]*(level:[0-9]*)[[:space:]]*$/\\1/p" "$TMP" | sed "s/[[:space:]]*$//" > "$TMP.ace"',
		'  while IFS= read -r ace; do',
		'    hit=0',
		'    for want in "$@"; do [ "$ace" = "$want" ] && hit=1; done',
		'    if [ "$hit" = 0 ]; then failed=$((failed+1)); printf "%s\\n" "RECHT ZU VIEL $ace  $dir"; fi',
		'  done < "$TMP.ace"',
		'  rm -f "$TMP.ace"',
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
	// Zuerst Ordner, Rechte und Liesmich-Datei aller Bereiche …
	areas.forEach((a, i) => {
		lines.push(`# Bereich: ${a.name.replace(/\p{Cc}/gu, ' ')}`);
		lines.push(`area ${shQuote(a.folder)}`);
		for (const r of a.rights) {
			lines.push(`right ${shQuote(a.folder)} ${shQuote(r.principal)} ${ACL_PERMS[r.right]}`);
			rightCount++;
		}
		lines.push(
			`only ${shQuote(a.folder)} ${a.rights.map((r) => shQuote(`${r.principal}:allow:${ACL_PERMS[r.right]}:fd--`)).join(' ')}`
		);
		const readme = `${a.folder}/${README_NAME}`;
		const mark = `FILESHIFT_LIESMICH_${i}`;
		lines.push(
			`if [ "$MODE" = "run" ] && [ -d ${shQuote(a.folder)} ] && ! there ${shQuote(readme)}; then`
		);
		lines.push(`cat > ${shQuote(readme)} <<'${mark}'`);
		// Eine Zeile, die wie die Endmarke aussieht, darf im Text nicht vorkommen
		lines.push(
			...a.readme
				.replace(/\r/g, '')
				.split('\n')
				.map((l) => (l.startsWith('FILESHIFT_LIESMICH_') ? ` ${l}` : l))
		);
		lines.push(mark, 'fi', '');
	});
	// … und nur wenn das geklappt hat, wird verschoben: Ohne Rechte käme niemand an die Dateien
	lines.push(
		'if [ "$MODE" = "run" ] && [ "$failed" -gt 0 ]; then',
		'  echo "ABBRUCH: Ordner oder Rechte konnten nicht angelegt werden. Es wurde nichts verschoben."',
		'  echo "ERGEBNIS $MODE $TOKEN $ok $missing $blocked $failed $rights"',
		'  exit 1',
		'fi',
		''
	);
	for (const a of areas) {
		lines.push(`# Bereich: ${a.name.replace(/\p{Cc}/gu, ' ')}`);
		for (const item of a.items) {
			lines.push(`move ${shQuote(item.from)} ${shQuote(item.to)}`);
			count++;
		}
		lines.push('');
	}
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
	{ nr: 2, label: 'Gruppen und Snapshot anlegen' },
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
