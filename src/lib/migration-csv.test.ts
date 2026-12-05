import { describe, expect, it } from 'vitest';
import {
	isUnder,
	joinFolders,
	MIGRATION_HEADER,
	mmCell,
	nearest,
	splitFolderUrl,
	toMigrationCsv,
	uncJoin,
	validateLibraryName
} from './migration-csv.ts';

describe('splitFolderUrl', () => {
	it('zerlegt die Adresse eines Kanalordners', () => {
		expect(
			splitFolderUrl('https://example.sharepoint.com/sites/Finanzen/Shared%20Documents/General')
		).toEqual({
			site: 'https://example.sharepoint.com/sites/Finanzen',
			libraryPath: 'Shared Documents',
			folder: 'General'
		});
	});
	it('kommt mit Umlauten, tieferen Ordnern und /teams/ zurecht', () => {
		expect(
			splitFolderUrl(
				'https://example.sharepoint.com/teams/Einkauf-Vertr%C3%A4ge/Freigegebene%20Dokumente/Vertr%C3%A4ge/Alt/'
			)
		).toEqual({
			site: 'https://example.sharepoint.com/teams/Einkauf-Vertr%C3%A4ge',
			libraryPath: 'Freigegebene Dokumente',
			folder: 'Verträge/Alt'
		});
	});
	it('nimmt die Bibliothek ohne Ordner', () => {
		expect(
			splitFolderUrl('https://example.sharepoint.com/sites/Archiv/Shared%20Documents')
		).toEqual({
			site: 'https://example.sharepoint.com/sites/Archiv',
			libraryPath: 'Shared Documents',
			folder: ''
		});
	});
	it('lehnt anderes ab', () => {
		expect(splitFolderUrl('kein link')).toBeNull();
		expect(splitFolderUrl('http://example.sharepoint.com/sites/A/B/C')).toBeNull();
		expect(splitFolderUrl('https://example.sharepoint.com/sites/A')).toBeNull();
		expect(splitFolderUrl('https://example.sharepoint.com/personal/x/Documents/A')).toBeNull();
		expect(splitFolderUrl('https://example.sharepoint.com/sites/A/%E0%A4%A/B')).toBeNull();
	});
});

describe('Pfade', () => {
	it('baut den UNC-Pfad', () => {
		expect(uncJoin('\\\\nas-a\\abteilungen', 'Finanzen/Alt')).toBe(
			'\\\\nas-a\\abteilungen\\Finanzen\\Alt'
		);
		expect(uncJoin('\\\\nas-a\\abteilungen\\', '')).toBe('\\\\nas-a\\abteilungen');
	});
	it('hängt Ordner aneinander', () => {
		expect(joinFolders('General', '/Jahresabschluss/', '')).toBe('General/Jahresabschluss');
		expect(joinFolders('', '')).toBe('');
	});
	it('erkennt Unterordner, nicht ähnliche Namen', () => {
		expect(isUnder('Finanzen/Alt', 'Finanzen')).toBe(true);
		expect(isUnder('Finanzen', 'Finanzen')).toBe(true);
		expect(isUnder('Finanzen2/Alt', 'Finanzen')).toBe(false);
		expect(isUnder('Finanzen', '')).toBe(true);
	});
	it('findet den tiefsten Ordner', () => {
		const rows = [{ sourcePath: 'Finanzen' }, { sourcePath: 'Finanzen/Alt' }];
		expect(nearest('Finanzen/Alt/a.pdf', rows)?.sourcePath).toBe('Finanzen/Alt');
		expect(nearest('Finanzen/Alt', rows, true)?.sourcePath).toBe('Finanzen');
		expect(nearest('Einkauf/a.pdf', rows)).toBeNull();
	});
});

describe('toMigrationCsv', () => {
	it('schreibt sechs Spalten mit Kopfzeile', () => {
		const csv = toMigrationCsv([
			{
				source: '\\\\nas-a\\abt\\Finanzen',
				site: 'https://example.sharepoint.com/sites/Finanzen',
				library: 'Documents',
				folder: 'General'
			},
			{
				source: '\\\\nas-a\\abt\\Einkauf, alt',
				site: 'https://example.sharepoint.com/sites/Einkauf',
				library: 'Documents',
				folder: ''
			}
		]);
		expect(csv.split('\r\n')).toEqual([
			MIGRATION_HEADER,
			'\\\\nas-a\\abt\\Finanzen,,,https://example.sharepoint.com/sites/Finanzen,Documents,General',
			'"\\\\nas-a\\abt\\Einkauf, alt",,,https://example.sharepoint.com/sites/Einkauf,Documents,',
			''
		]);
	});
	it('setzt Anführungszeichen nur wenn nötig und verändert Werte nicht', () => {
		expect(mmCell('=Ordner')).toBe('=Ordner');
		expect(mmCell('a "b"')).toBe('"a ""b"""');
	});
});

describe('validateLibraryName', () => {
	it('prüft den Namen', () => {
		expect(validateLibraryName('Dokumente')).toBeNull();
		expect(validateLibraryName('  ')).not.toBeNull();
		// Kein Anfang, den Excel als Formel liest
		for (const name of ['=1+1', '+1', '-1', '@SUM(1)', ' =A1', 'a\tb'])
			expect(validateLibraryName(name), name).not.toBeNull();
		expect(validateLibraryName('Dokumente 2024 - Archiv')).toBeNull();
		expect(validateLibraryName('a/b')).not.toBeNull();
		expect(validateLibraryName('x'.repeat(101))).not.toBeNull();
	});
});
