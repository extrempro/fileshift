/**
 * Prüfregeln für Dateien und Ordner (docs/spec.md, Abschnitt 7).
 * Reine Funktionen ohne Datenbank und Dateisystem, damit sie einzeln testbar sind.
 */

export type Severity = 'blocker' | 'warning' | 'excluded';

export interface Hit {
	rule: string;
	severity: Severity;
	details?: Record<string, unknown>;
}

export interface RuleConfig {
	/** Höchstlänge des Pfads am Ziel (SharePoint) */
	maxTargetPath: number;
	/** Angenommene Länge des Ziel-Präfix, solange es kein Mapping gibt */
	targetPrefixLength: number;
	/** Ab dieser Länge des lokalen Sync-Pfads gibt es eine Warnung */
	maxLocalPath: number;
	/** Angenommene Länge des lokalen Präfix (C:\Users\…\Team - Kanal\) */
	localPrefixLength: number;
	/** Ab dieser Größe kann die Datei nicht migriert werden */
	blockBytes: number;
	/** Ab dieser Größe gilt die Datei als „sehr groß“ */
	warnBytes: number;
	/** Verknüpfungen (.lnk) automatisch ausschließen */
	excludeLnk: boolean;
}

const GIB = 1024 ** 3;

export const DEFAULT_RULES: RuleConfig = {
	maxTargetPath: 400,
	targetPrefixLength: 60,
	maxLocalPath: 255,
	localPrefixLength: 60,
	blockBytes: 250 * GIB,
	warnBytes: 10 * GIB,
	excludeLnk: true
};

/** Werte aus der Einstellung „scan.rules“ übernehmen, nur gültige Zahlen. */
export function mergeRules(stored: unknown): RuleConfig {
	const out = { ...DEFAULT_RULES };
	if (!stored || typeof stored !== 'object') return out;
	const s = stored as Record<string, unknown>;
	for (const key of [
		'maxTargetPath',
		'targetPrefixLength',
		'maxLocalPath',
		'localPrefixLength',
		'blockBytes',
		'warnBytes'
	] as const) {
		const v = s[key];
		if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[key] = v;
	}
	if (typeof s.excludeLnk === 'boolean') out.excludeLnk = s.excludeLnk;
	return out;
}

const EXCLUDED_DIRS = new Set([
	// Synology
	'@eadir',
	'#recycle',
	'#snapshot',
	'@synoresource',
	'.synologyworkingdirectory',
	// Windows: DFS-Replikation, Systemordner am Laufwerksanfang, Papierkorb
	'dfsrprivate',
	'system volume information',
	'$recycle.bin'
]);

/** Systemordner der Synology und von Windows: werden nicht durchsucht und nicht migriert. */
export function isExcludedDir(name: string): boolean {
	return EXCLUDED_DIRS.has(name.toLowerCase());
}

/** Regel, nach der eine Datei automatisch ausgeschlossen wird, sonst null. */
export function excludedFileRule(name: string, cfg: RuleConfig = DEFAULT_RULES): string | null {
	const lower = name.toLowerCase();
	if (lower === 'thumbs.db' || lower === 'desktop.ini') return 'excluded_windows';
	if (lower === '.ds_store' || name.startsWith('._')) return 'excluded_mac';
	if (name.startsWith('~$') || lower.endsWith('.tmp')) return 'excluded_temp';
	if (cfg.excludeLnk && lower.endsWith('.lnk')) return 'excluded_shortcut';
	return null;
}

const INVALID_CHARS = /["*:<>?/\\|]/;
const RESERVED_BASE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

/**
 * Zeichen aus dem privaten Unicode-Bereich U+F000–U+F0FF: So zeigt ein
 * CIFS-Mount Zeichen an, die unter Windows nicht erlaubt sind (z. B. „:“).
 */
function hasMappedChar(name: string): boolean {
	for (let i = 0; i < name.length; i++) {
		const c = name.charCodeAt(i);
		if (c >= 0xf000 && c <= 0xf0ff) return true;
	}
	return false;
}

/** Prüft den Namen einer Datei oder eines Ordners. depth: 1 = direkt in der Quelle. */
export function checkName(name: string, opts: { isDir: boolean; depth: number }): Hit[] {
	const hits: Hit[] = [];
	if (INVALID_CHARS.test(name) || hasMappedChar(name)) {
		hits.push({ rule: 'invalid_char', severity: 'blocker' });
	}
	if (name !== name.trim()) hits.push({ rule: 'leading_trailing_space', severity: 'blocker' });
	const lower = name.toLowerCase();
	const base = lower.split('.')[0];
	if (lower === '.lock' || RESERVED_BASE.test(base) || lower.includes('_vti_')) {
		hits.push({ rule: 'reserved_name', severity: 'blocker' });
	} else if (opts.isDir && opts.depth === 1 && lower === 'forms') {
		hits.push({ rule: 'reserved_name', severity: 'blocker', details: { topLevel: true } });
	}
	if (name !== name.normalize('NFC')) hits.push({ rule: 'nfd_name', severity: 'warning' });
	return hits;
}

const TYPE_RULES: [string, string[]][] = [
	['type_access', ['.mdb', '.accdb']],
	['type_pst', ['.pst']],
	['type_onenote', ['.one']],
	['type_cad', ['.dwg']],
	['type_executable', ['.exe', '.msi', '.bat', '.cmd', '.ps1', '.vbs']]
];

/** Dateitypen, die ankommen, aber danach evtl. nicht mehr funktionieren. */
export function checkType(name: string): Hit[] {
	const lower = name.toLowerCase();
	for (const [rule, exts] of TYPE_RULES) {
		if (exts.some((e) => lower.endsWith(e))) return [{ rule, severity: 'warning' }];
	}
	return [];
}

export function checkSize(bytes: number, cfg: RuleConfig = DEFAULT_RULES): Hit[] {
	if (bytes > cfg.blockBytes)
		return [{ rule: 'too_large', severity: 'blocker', details: { bytes } }];
	if (bytes > cfg.warnBytes)
		return [{ rule: 'very_large', severity: 'warning', details: { bytes } }];
	return [];
}

/** Zugeordneter Ordner (Mapping) mit der Länge seines Ziel-Präfix. */
export interface MappedPrefix {
	/** Quellordner des Mappings, relativ zur Quelle */
	path: string;
	prefixLength: number;
}

/**
 * Pfadlänge am Ziel und im lokalen Sync. relPath ist der Pfad relativ zur Quelle.
 * Solange es kein Mapping gibt, wird mit angenommenen Präfixlängen gerechnet
 * (details.provisional).
 */
export function checkPathLength(
	relPath: string,
	cfg: RuleConfig = DEFAULT_RULES,
	mapped: MappedPrefix | null = null
): Hit[] {
	// Mit Mapping: echtes Ziel-Präfix plus Pfad ab dem zugeordneten Ordner
	const relLength = mapped
		? Math.max(0, relPath.length - mapped.path.length - (mapped.path ? 1 : 0))
		: relPath.length;
	const prefixLength = mapped ? mapped.prefixLength : cfg.targetPrefixLength;
	const target = prefixLength + relLength;
	if (target > cfg.maxTargetPath) {
		return [
			{
				rule: 'path_length',
				severity: 'blocker',
				details: { relLength, prefixLength, total: target, provisional: !mapped }
			}
		];
	}
	const local = cfg.localPrefixLength + relLength;
	if (local > cfg.maxLocalPath) {
		return [
			{
				rule: 'local_path_length',
				severity: 'warning',
				details: { relLength, prefixLength: cfg.localPrefixLength, total: local, provisional: true }
			}
		];
	}
	return [];
}

/** Alle Regeln für eine Datei, die nicht ausgeschlossen ist. */
export function checkFile(
	name: string,
	relPath: string,
	bytes: number,
	depth: number,
	cfg: RuleConfig = DEFAULT_RULES,
	mapped: MappedPrefix | null = null
): Hit[] {
	return [
		...checkName(name, { isDir: false, depth }),
		...checkType(name),
		...checkSize(bytes, cfg),
		...checkPathLength(relPath, cfg, mapped)
	];
}
