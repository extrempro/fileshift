import { describe, expect, it } from 'vitest';
import { csvRecords, detectDelimiter, parseCsv } from './csv.ts';
import {
	classifyFailure,
	parseFailureReport,
	parseSummaryReport,
	sourceKey,
	taskVerdict,
	canAccept,
	isSettled,
	validateAcceptReason
} from './migration-reports.ts';

describe('CSV', () => {
	it('liest Anführungszeichen, Kommas und Zeilenumbrüche in Feldern', () => {
		expect(parseCsv('a,b\r\n"x, y","sagt ""hallo"""\n\n"zwei\nZeilen",3')).toEqual([
			['a', 'b'],
			['x, y', 'sagt "hallo"'],
			['zwei\nZeilen', '3']
		]);
	});
	it('erkennt Semikolon und entfernt die Markierung am Dateianfang', () => {
		expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
		expect(parseCsv('\uFEFFa;b\n1;2')).toEqual([
			['a', 'b'],
			['1', '2']
		]);
	});
	it('gibt Zeilen als Objekte mit kleingeschriebenen Spalten', () => {
		expect(csvRecords('Task Name , Status\nA,Success\nB')).toEqual({
			columns: ['task name', 'status'],
			rows: [
				{ 'task name': 'A', status: 'Success' },
				{ 'task name': 'B', status: '' }
			]
		});
		expect(csvRecords('')).toEqual({ columns: [], rows: [] });
	});
});

const SUMMARY_HEAD =
	'Task name,Status,Source,Destination,Total scanned items,Total to be migrated items,Migrated items,Items not migrated,Total bytes,Total GB,Migrated bytes,Migrated GB,Agent,Duration,TaskID,Task failure reason,Agent group';

describe('Zusammenfassung', () => {
	it('liest eine Zeile je Aufgabe', () => {
		const csv = [
			SUMMARY_HEAD,
			'Finanzen,Success,\\\\nas-a\\abt\\Finanzen,https://example.sharepoint.com/sites/Finanzen/Documents,120,118,118,0,5000,0,4900,0,pc-1,12,t1,,Standard',
			'"Einkauf, alt",Failure,"\\\\nas-a\\abt\\Einkauf, alt",https://example.sharepoint.com/sites/Einkauf/Documents,10,10,7,3,100,0,70,0,pc-1,2,t2,Some items failed,Standard'
		].join('\r\n');
		const r = parseSummaryReport(csv);
		expect(r.ok).toBe(true);
		if (!r.ok) return;
		expect(r.rows).toEqual([
			{
				source: '\\\\nas-a\\abt\\Finanzen',
				destination: 'https://example.sharepoint.com/sites/Finanzen/Documents',
				status: 'success',
				toMigrate: 118,
				migrated: 118,
				notMigrated: 0,
				migratedBytes: 4900,
				failureReason: ''
			},
			expect.objectContaining({
				source: '\\\\nas-a\\abt\\Einkauf, alt',
				status: 'failure',
				migrated: 7,
				notMigrated: 3,
				failureReason: 'Some items failed'
			})
		]);
	});
	it('nimmt nur ganze Zahlen an, die die Datenbank fassen kann, und kein NUL-Zeichen', () => {
		const line = (items: string, bytes: string) =>
			`A\0,Success,\\\\nas-a\\abt\\A,https://example.sharepoint.com/sites/A/Documents,1,${items},${items},0,1,0,${bytes},0,pc-1,1,t1,,Standard`;
		const r = parseSummaryReport(
			[SUMMARY_HEAD, line('1.5', '1e30'), line('3000000000', '9000000000')].join('\r\n')
		);
		expect(r.ok).toBe(true);
		if (!r.ok) return;
		expect(r.rows[0]).toMatchObject({ toMigrate: null, migrated: null, migratedBytes: null });
		// Mehr als eine Zählspalte fasst: nicht angegeben; die Datenmenge darf so groß sein
		expect(r.rows[1]).toMatchObject({ toMigrate: null, migratedBytes: 9000000000 });
		expect(JSON.stringify(r.rows)).not.toContain('\\u0000');
	});

	it('lehnt eine andere Datei ab', () => {
		const r = parseSummaryReport('Source,Item name,Message\na,b,c');
		expect(r).toEqual({
			ok: false,
			error: 'Das ist nicht die Zusammenfassung von Migration Manager: Die Spalte „status“ fehlt.'
		});
	});
	it('vergleicht Quellpfade ohne Rücksicht auf Schreibweise und Schrägstrich am Ende', () => {
		expect(sourceKey('\\\\NAS-A\\Abt\\Finanzen\\')).toBe(sourceKey('//nas-a/abt/finanzen'));
	});
	it('urteilt über eine Aufgabe', () => {
		expect(taskVerdict(null)).toBe('missing');
		expect(taskVerdict({ status: 'success', notMigrated: 0 })).toBe('ok');
		expect(taskVerdict({ status: 'success', notMigrated: 2 })).toBe('failed');
		expect(taskVerdict({ status: 'failure', notMigrated: null })).toBe('failed');
		expect(taskVerdict({ status: 'in progress', notMigrated: null })).toBe('running');
	});

	it('nimmt Fehlendes nur hin, solange nicht mehr fehlt', () => {
		const t = { status: 'failure', notMigrated: 3 };
		expect(taskVerdict(t, { notMigrated: 3 })).toBe('accepted');
		expect(taskVerdict({ ...t, notMigrated: 2 }, { notMigrated: 3 })).toBe('accepted');
		expect(taskVerdict({ ...t, notMigrated: 4 }, { notMigrated: 3 })).toBe('failed');
		expect(taskVerdict({ status: 'success', notMigrated: 0 }, { notMigrated: 3 })).toBe('ok');
		expect(taskVerdict({ status: 'in progress', notMigrated: 3 }, { notMigrated: 3 })).toBe(
			'running'
		);
		expect(isSettled('accepted') && isSettled('ok') && !isSettled('failed')).toBe(true);
		expect(canAccept(t)).toBe(true);
		// Ganz gescheitert oder ohne Zahl: nicht hinnehmbar
		expect(canAccept({ status: 'failure', notMigrated: null })).toBe(false);
		expect(canAccept({ status: 'failure', notMigrated: 0 })).toBe(false);
		expect(canAccept({ status: 'success', notMigrated: 0 })).toBe(false);
		expect(canAccept(null)).toBe(false);
		expect(validateAcceptReason('  ')).toContain('warum');
		expect(validateAcceptReason('x'.repeat(301))).toContain('300');
		expect(validateAcceptReason('Alte Sicherungen, niemand braucht sie')).toBeNull();
	});
});

describe('Fehlerliste', () => {
	it('liest und ordnet die Fehler ein', () => {
		const csv = [
			'Source,Destination,Item name,Extension,Item size,Content type,Status,Result category,Message,Error code,Source item ID,Destination item ID,Package number,Migration job ID,Incremental Round,Task ID,Device name',
			'\\\\nas-a\\abt\\Finanzen\\Plan.xlsx,https://example.sharepoint.com/sites/Finanzen,Plan.xlsx,xlsx,10,File,Failed,FILE IN USE,The file is being used by another process,0x1,,,1,j1,0,t1,pc-1',
			'\\\\nas-a\\abt\\Finanzen\\a:b.txt,https://example.sharepoint.com/sites/Finanzen,a:b.txt,txt,10,File,Failed,INVALID NAME,The item name contains invalid characters,0x2,,,1,j1,0,t1,pc-1',
			'\\\\nas-a\\abt\\Finanzen\\x.bin,https://example.sharepoint.com/sites/Finanzen,x.bin,bin,10,File,Failed,OTHER,Etwas Unerwartetes,0x3,,,1,j1,0,t1,pc-1'
		].join('\n');
		const r = parseFailureReport(csv);
		expect(r.ok).toBe(true);
		if (!r.ok) return;
		expect(r.rows.map((f) => [f.itemName, f.kind, f.errorCode])).toEqual([
			['Plan.xlsx', 'transient', '0x1'],
			['a:b.txt', 'permanent', '0x2'],
			['x.bin', 'unknown', '0x3']
		]);
	});
	it('kennt auch die Spalte „File name“ und lehnt anderes ab', () => {
		expect(parseFailureReport('Source,File name,Message\na,b,Timeout').ok).toBe(true);
		expect(parseFailureReport(SUMMARY_HEAD + '\n').ok).toBe(false);
	});
	it('ordnet nach Stichwörtern ein', () => {
		expect(classifyFailure('', 'Request was throttled, try again later')).toBe('transient');
		expect(classifyFailure('', 'The file path is too long')).toBe('permanent');
		expect(classifyFailure('', 'Access denied')).toBe('permanent');
		expect(classifyFailure('', '')).toBe('unknown');
	});
});
