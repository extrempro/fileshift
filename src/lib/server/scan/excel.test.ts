import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { excelDriveLinks, externalTargets, isDrivePath, readZipEntries } from './excel.ts';
import { makeZip } from './zip-testhilfe.ts';

const rels = (...targets: string[]) =>
	`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${targets
		.map(
			(t, i) =>
				`<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" Target="${t}" TargetMode="External"/>`
		)
		.join('')}<Relationship Id="x" Type="t" Target="../intern.xml"/></Relationships>`;

describe('Verknüpfungen erkennen', () => {
	it('liest nur externe Ziele und dekodiert XML', () => {
		expect(externalTargets(rels('file:///\\\\nas-a\\abt\\Planung.xlsx', 'A &amp; B.xlsx'))).toEqual(
			['file:///\\\\nas-a\\abt\\Planung.xlsx', 'A & B.xlsx']
		);
		expect(externalTargets('<Relationships/>')).toEqual([]);
	});

	it('erkennt Laufwerks- und UNC-Pfade, nicht relative oder Web-Ziele', () => {
		expect(isDrivePath('file:///\\\\nas-a\\abt\\Planung.xlsx')).toBe(true);
		expect(isDrivePath('\\\\nas-a\\abt\\Planung.xlsx')).toBe(true);
		expect(isDrivePath('file:///S:\\Finanzen\\Planung.xlsx')).toBe(true);
		expect(isDrivePath('file:///%5C%5Cnas-a%5Cabt%5CPlanung.xlsx')).toBe(true);
		expect(isDrivePath('S:/Finanzen/Planung.xlsx')).toBe(true);
		expect(isDrivePath('Planung.xlsx')).toBe(false);
		expect(isDrivePath('../Planung.xlsx')).toBe(false);
		expect(isDrivePath('https://example.com/Planung.xlsx')).toBe(false);
		expect(isDrivePath('100%.xlsx')).toBe(false);
	});
});

describe('Arbeitsmappen lesen', () => {
	let dir: string;
	beforeAll(async () => {
		dir = await mkdtemp(join(tmpdir(), 'fileshift-xlsx-'));
		await writeFile(
			join(dir, 'mit.xlsx'),
			makeZip([
				{ name: 'xl/workbook.xml', data: '<workbook/>' },
				{
					name: 'xl/externalLinks/_rels/externalLink1.xml.rels',
					data: rels('file:///\\\\nas-a\\abt\\Planung.xlsx')
				},
				{
					name: 'xl/externalLinks/_rels/externalLink2.xml.rels',
					data: rels('Lokal.xlsx', 'S:\\Budget.xlsx'),
					store: true
				}
			])
		);
		await writeFile(
			join(dir, 'ohne.xlsx'),
			makeZip([{ name: 'xl/workbook.xml', data: '<workbook/>' }])
		);
		await writeFile(
			join(dir, 'kein-zip.xlsx'),
			'Das ist keine Arbeitsmappe, sondern nur Text. '.repeat(3)
		);
		await writeFile(join(dir, 'leer.xlsx'), '');
	});
	afterAll(() => rm(dir, { recursive: true, force: true }));

	it('findet Verknüpfungen auf Laufwerke (gepackt und ungepackt)', async () => {
		expect((await excelDriveLinks(join(dir, 'mit.xlsx'))).sort()).toEqual([
			'S:\\Budget.xlsx',
			'file:///\\\\nas-a\\abt\\Planung.xlsx'
		]);
		expect(await excelDriveLinks(join(dir, 'ohne.xlsx'))).toEqual([]);
	});

	it('Dateien, die kein ZIP sind, ergeben keine Funde', async () => {
		expect(await excelDriveLinks(join(dir, 'kein-zip.xlsx'))).toEqual([]);
		expect(await excelDriveLinks(join(dir, 'leer.xlsx'))).toEqual([]);
	});

	it('liest nur die gewünschten Einträge', async () => {
		const entries = await readZipEntries(join(dir, 'mit.xlsx'), (n) => n === 'xl/workbook.xml');
		expect([...entries!.keys()]).toEqual(['xl/workbook.xml']);
		expect(entries!.get('xl/workbook.xml')!.toString()).toBe('<workbook/>');
	});
});
