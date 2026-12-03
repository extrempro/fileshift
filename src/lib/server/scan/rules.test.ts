import { describe, expect, it } from 'vitest';
import {
	checkFile,
	checkName,
	checkPathLength,
	checkSize,
	checkType,
	DEFAULT_RULES,
	excludedFileRule,
	isExcludedDir,
	mergeRules
} from './rules.ts';

const rules = (hits: { rule: string }[]) => hits.map((h) => h.rule);

describe('Ausschlüsse', () => {
	it('erkennt Systemordner der Synology und von Windows', () => {
		expect(isExcludedDir('@eaDir')).toBe(true);
		expect(isExcludedDir('#recycle')).toBe(true);
		expect(isExcludedDir('#snapshot')).toBe(true);
		expect(isExcludedDir('DfsrPrivate')).toBe(true);
		expect(isExcludedDir('System Volume Information')).toBe(true);
		expect(isExcludedDir('$RECYCLE.BIN')).toBe(true);
		expect(isExcludedDir('Dfsr')).toBe(false);
		expect(isExcludedDir('Archiv')).toBe(false);
	});

	it('schließt Systemdateien, Temp-Dateien und Verknüpfungen aus', () => {
		expect(excludedFileRule('Thumbs.db')).toBe('excluded_windows');
		expect(excludedFileRule('desktop.ini')).toBe('excluded_windows');
		expect(excludedFileRule('.DS_Store')).toBe('excluded_mac');
		expect(excludedFileRule('._Bild.jpg')).toBe('excluded_mac');
		expect(excludedFileRule('~$Bericht.docx')).toBe('excluded_temp');
		expect(excludedFileRule('x.TMP')).toBe('excluded_temp');
		expect(excludedFileRule('Für Technik.lnk')).toBe('excluded_shortcut');
		expect(excludedFileRule('Für Technik.lnk', { ...DEFAULT_RULES, excludeLnk: false })).toBeNull();
		expect(excludedFileRule('Bericht.docx')).toBeNull();
	});
});

describe('Namen', () => {
	it('meldet unzulässige Zeichen, auch vom CIFS-Mount umgesetzte', () => {
		expect(rules(checkName('Herbst: Entwürfe', { isDir: true, depth: 2 }))).toEqual([
			'invalid_char'
		]);
		expect(rules(checkName('Vertrag?.docx', { isDir: false, depth: 2 }))).toEqual(['invalid_char']);
		expect(rules(checkName('Herbst\uf03a Entwürfe', { isDir: true, depth: 2 }))).toEqual([
			'invalid_char'
		]);
		expect(checkName('Bericht 2024 (final).docx', { isDir: false, depth: 2 })).toEqual([]);
	});

	it('meldet Leerzeichen am Anfang oder Ende', () => {
		expect(rules(checkName(' Angebote 2024', { isDir: true, depth: 2 }))).toEqual([
			'leading_trailing_space'
		]);
		expect(rules(checkName('Angebote ', { isDir: true, depth: 2 }))).toEqual([
			'leading_trailing_space'
		]);
	});

	it('meldet reservierte Namen', () => {
		expect(rules(checkName('aux.pdf', { isDir: false, depth: 3 }))).toEqual(['reserved_name']);
		expect(rules(checkName('COM1', { isDir: true, depth: 3 }))).toEqual(['reserved_name']);
		expect(rules(checkName('.lock', { isDir: false, depth: 3 }))).toEqual(['reserved_name']);
		expect(rules(checkName('alt_vti_cnf', { isDir: true, depth: 3 }))).toEqual(['reserved_name']);
		expect(checkName('Auxiliar.pdf', { isDir: false, depth: 3 })).toEqual([]);
		expect(checkName('Console.txt', { isDir: false, depth: 3 })).toEqual([]);
	});

	it('„forms“ nur als Ordner auf oberster Ebene', () => {
		expect(rules(checkName('Forms', { isDir: true, depth: 1 }))).toEqual(['reserved_name']);
		expect(checkName('Forms', { isDir: true, depth: 2 })).toEqual([]);
		expect(checkName('forms', { isDir: false, depth: 1 })).toEqual([]);
	});

	it('warnt bei Mac-Schreibweise (NFD)', () => {
		expect(rules(checkName('Pru\u0308fung.jpg', { isDir: false, depth: 2 }))).toEqual(['nfd_name']);
		expect(checkName('Prüfung.jpg', { isDir: false, depth: 2 })).toEqual([]);
	});
});

describe('Dateitypen und Größe', () => {
	it('warnt bei problematischen Typen', () => {
		expect(rules(checkType('Bestellungen.ACCDB'))).toEqual(['type_access']);
		expect(rules(checkType('Postfach.pst'))).toEqual(['type_pst']);
		expect(rules(checkType('Notizen.one'))).toEqual(['type_onenote']);
		expect(rules(checkType('Halle.dwg'))).toEqual(['type_cad']);
		expect(rules(checkType('setup.exe'))).toEqual(['type_executable']);
		expect(checkType('Bericht.pdf')).toEqual([]);
	});

	it('blockiert über 250 GB und warnt über 10 GB', () => {
		const gib = 1024 ** 3;
		expect(rules(checkSize(251 * gib))).toEqual(['too_large']);
		expect(rules(checkSize(250 * gib))).toEqual(['very_large']);
		expect(rules(checkSize(11 * gib))).toEqual(['very_large']);
		expect(checkSize(10 * gib)).toEqual([]);
	});
});

describe('Pfadlänge', () => {
	it('blockiert, wenn Präfix plus Pfad über 400 Zeichen liegt', () => {
		const [hit] = checkPathLength('a'.repeat(341));
		expect(hit.rule).toBe('path_length');
		expect(hit.details).toMatchObject({ relLength: 341, prefixLength: 60, total: 401 });
		expect(rules(checkPathLength('a'.repeat(340)))).toEqual(['local_path_length']);
	});

	it('warnt beim lokalen Sync-Pfad über 255 Zeichen', () => {
		expect(rules(checkPathLength('a'.repeat(196)))).toEqual(['local_path_length']);
		expect(checkPathLength('a'.repeat(195))).toEqual([]);
	});
});

describe('checkFile und Einstellungen', () => {
	it('kombiniert die Regeln', () => {
		expect(rules(checkFile('aux.pst', 'Alt/aux.pst', 5, 2))).toEqual(['reserved_name', 'type_pst']);
		expect(rules(checkFile('Alt: 2016.pst', 'Alt/Alt: 2016.pst', 5, 2))).toEqual([
			'invalid_char',
			'type_pst'
		]);
	});

	it('übernimmt nur gültige gespeicherte Werte', () => {
		expect(mergeRules(null)).toEqual(DEFAULT_RULES);
		const merged = mergeRules({
			targetPrefixLength: 80,
			warnBytes: -1,
			maxTargetPath: 'x',
			excludeLnk: false
		});
		expect(merged.targetPrefixLength).toBe(80);
		expect(merged.warnBytes).toBe(DEFAULT_RULES.warnBytes);
		expect(merged.maxTargetPath).toBe(400);
		expect(merged.excludeLnk).toBe(false);
	});
});
