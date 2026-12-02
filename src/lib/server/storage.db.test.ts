/** Speicher in SharePoint gegen eine echte Datenbank. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GB } from '../storage.ts';
import { closeTestDb, resetTestDb, testDbUrl } from './db/test-db.ts';

const HEAD = 'Report Refresh Date,Site Type,Storage Used (Byte),Report Date,Report Period';

describe.skipIf(!testDbUrl)('Speicher in SharePoint', () => {
	let actor = '';

	beforeAll(async () => {
		await resetTestDb();
		const { upsertAccountFromLogin } = await import('./accounts.ts');
		actor = (
			await upsertAccountFromLogin({
				entraId: '00000000-0000-4000-8000-000000000f01',
				displayName: 'Ina Beispiel',
				userPrincipalName: 'ina@example.com'
			})
		).id;
	});
	afterAll(closeTestDb);

	it('beginnt ohne Angaben', async () => {
		const { loadStorage } = await import('./storage.ts');
		const s = await loadStorage();
		expect(s.config).toEqual({ quotaGb: null, reservePercent: 10, auto: true });
		expect(s.state).toMatchObject({ quotaBytes: null, usedBytes: null, freeBytes: null });
	});

	it('liest den Bericht höchstens einmal am Tag und merkt sich Fehler', async () => {
		const { loadStorage, refreshStorage, saveStorage } = await import('./storage.ts');
		await saveStorage({ quotaGb: 1000, reservePercent: 10, auto: true }, null, actor);
		const day1 = new Date('2026-12-01T03:00:00Z');
		let reads = 0;
		const report = (bytes: number, date: string) => async () => {
			reads++;
			return `${HEAD}\n2026-12-01,All,${bytes},${date},7\n`;
		};
		expect(await refreshStorage(day1, report(400 * GB, '2026-11-29'))).toBe('ok');
		expect(await refreshStorage(day1, report(1, '2026-11-29'))).toBe('skipped');
		expect(reads).toBe(1);
		let s = await loadStorage();
		expect(s.state.freeBytes).toBe(600 * GB);
		expect(s.state.sample).toMatchObject({ date: '2026-11-29', source: 'report' });

		// Fehler: Der alte Wert bleibt, die Anzeige nennt den Grund
		const day2 = new Date('2026-12-02T03:00:00Z');
		expect(
			await refreshStorage(day2, async () => {
				throw new Error('Graph antwortet mit 500');
			})
		).toBe('failed');
		s = await loadStorage();
		expect(s.status.error).toBe('Graph antwortet mit 500');
		expect(s.state.usedBytes).toBe(400 * GB);
		expect(await refreshStorage(day2, report(1, '2026-11-30'))).toBe('skipped');

		// Unbrauchbarer Bericht
		const day3 = new Date('2026-12-03T03:00:00Z');
		expect(await refreshStorage(day3, async () => 'kein csv')).toBe('failed');
	});

	it('lässt einen jüngeren Wert von Hand stehen und kann das Lesen abschalten', async () => {
		const { loadStorage, refreshStorage, saveStorage } = await import('./storage.ts');
		const day4 = new Date('2026-12-04T03:00:00Z');
		await saveStorage({ quotaGb: 1000, reservePercent: 20, auto: true }, 500, actor, day4);
		const day5 = new Date('2026-12-05T03:00:00Z');
		await refreshStorage(day5, async () => `${HEAD}\n2026-12-05,All,${450 * GB},2026-12-03,7\n`);
		let s = await loadStorage();
		expect(s.state.sample).toMatchObject({ date: '2026-12-04', source: 'manual' });
		expect(s.state.usedBytes).toBe(500 * GB);
		expect(s.state.reserveBytes).toBe(200 * GB);

		await saveStorage({ quotaGb: 1000, reservePercent: 20, auto: false }, null, actor);
		const day6 = new Date('2026-12-06T03:00:00Z');
		expect(await refreshStorage(day6, async () => `${HEAD}\n2026-12-06,All,1,2026-12-05,7\n`)).toBe(
			'skipped'
		);
		s = await loadStorage();
		expect(s.state.usedBytes).toBe(500 * GB);
	});
});
