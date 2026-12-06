import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	buildPurgeScript,
	currentPurgeStep,
	isPurgeablePath,
	lockScriptParts,
	parsePurgeResult,
	purgeDueAt,
	purgeProblems
} from './purge.ts';
import { buildLockScript } from './write-lock.ts';

/** Der echte Lauf braucht einen Ordner direkt unter / (wie /volume1); ohne Recht dazu entfällt er. */
const canUseRoot = (() => {
	const probe = `/volume9probe${process.pid}`;
	try {
		mkdirSync(probe);
		rmSync(probe, { recursive: true });
		return true;
	} catch {
		return false;
	}
})();

const ENTRY = 'group:FIRMA-A\\Domain Users:deny:-w-pdD-A-W-Co:fd--';

describe('Frist bis zum Löschen', () => {
	it('liegt sechs Monate nach „abgeschlossen“', () => {
		expect(purgeDueAt(null)).toBeNull();
		expect(purgeDueAt(new Date('2027-01-15T09:30:00Z'))!.toISOString()).toBe(
			'2027-07-15T09:30:00.000Z'
		);
		// Monatsende: 31.08. + 6 Monate ist der letzte Tag im Februar, nicht der 3. März
		expect(purgeDueAt(new Date('2027-08-31T12:00:00Z'))!.toISOString()).toBe(
			'2028-02-29T12:00:00.000Z'
		);
		expect(purgeDueAt(new Date('2026-08-31T12:00:00Z'))!.toISOString()).toBe(
			'2027-02-28T12:00:00.000Z'
		);
	});
});

describe('Ordner aus dem Skript des Schreibschutzes', () => {
	it('liest Eintrag und Ordner so, wie sie gesperrt wurden', () => {
		const folders = ['/volume1/abt/Finanzen', "/volume1/abt/Ina's Ordner", '/volume1/abt/A B'];
		const { script } = buildLockScript({
			title: 'Finanzen',
			token: 'abcd1234',
			principal: 'group:FIRMA-A\\Domain Users',
			folders
		});
		expect(lockScriptParts(script)).toEqual({ entry: ENTRY, folders });
		expect(lockScriptParts('')).toEqual({ entry: null, folders: [] });
	});
});

describe('Was gelöscht werden darf', () => {
	it('nur Ordner unter einer Freigabe, nie die Freigabe selbst', () => {
		expect(isPurgeablePath('/volume1/abt/Finanzen')).toBe(true);
		expect(isPurgeablePath('/volume12/abt/Finanzen/Alt')).toBe(true);
		for (const p of [
			'/volume1/abt',
			'/volume1',
			'/',
			'/volume1/abt/',
			'/volume1/abt/../x',
			'/home/x/y',
			'volume1/abt/x',
			'/volume1/abt/a\nb'
		])
			expect(isPurgeablePath(p), JSON.stringify(p)).toBe(false);
	});
});

describe('Löschskript', () => {
	const folders = ['/volume1/abt/Finanzen', "/volume1/abt/Ina's Ordner"];
	const { script, count } = buildPurgeScript({
		title: 'Finanzen',
		token: 'abcd1234',
		entry: ENTRY,
		folders
	});

	it('ist gültiges sh und nennt jeden Ordner', () => {
		expect(count).toBe(2);
		execFileSync('sh', ['-n'], { input: script });
		expect(script).toContain(`folder '/volume1/abt/Finanzen'`);
		expect(script).toContain(`folder '/volume1/abt/Ina'\\''s Ordner'`);
		expect(script).toContain('ERGEBNIS $MODE $TOKEN $ok $skipped $failed');
	});

	it.skipIf(!canUseRoot)('löscht nur Ordner mit dem Eintrag des Schreibschutzes', () => {
		// Probelauf mit nachgebautem synoacltool in einem Ordner, der wie ein Volume aussieht
		const root = mkdtempSync(join(tmpdir(), 'purge-'));
		const bin = join(root, 'bin');
		mkdirSync(bin);
		const vol = `/volume9${Date.now()}`;
		try {
			mkdirSync(`${vol}/abt/geschuetzt/unten`, { recursive: true });
			mkdirSync(`${vol}/abt/ohne`, { recursive: true });
			writeFileSync(`${vol}/abt/geschuetzt/unten/datei.txt`, 'x');
			writeFileSync(
				join(bin, 'synoacltool'),
				`#!/bin/sh\ncase "$2" in\n  *geschuetzt) echo "ACL version: 1"; echo "\t [0] ${ENTRY}  (level:0)";;\n  *) echo "\t [0] user:x:allow:rwx:fd-- (level:1)";;\nesac\n`,
				{ mode: 0o755 }
			);
			const s = buildPurgeScript({
				title: 'T',
				token: 'abcd1234',
				entry: ENTRY,
				folders: [`${vol}/abt/geschuetzt`, `${vol}/abt/ohne`, `${vol}/abt/weg`]
			}).script;
			const file = join(root, 's.sh');
			writeFileSync(file, s);
			const run = (mode: string) =>
				execFileSync('sh', [file, mode], {
					env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }
				}).toString();
			const probe = run('probe');
			expect(probe).toMatch(/ERGEBNIS probe abcd1234 2 1 0/);
			expect(probe).toContain('OHNE SCHUTZ');
			const del = run('delete');
			expect(del).toMatch(/ERGEBNIS delete abcd1234 2 1 0/);
			expect(() => execFileSync('test', ['-e', `${vol}/abt/geschuetzt`])).toThrow();
			execFileSync('test', ['-d', `${vol}/abt/ohne`]);
			expect(run('check')).toMatch(/ERGEBNIS check abcd1234 2 0 1/);
		} finally {
			rmSync(root, { recursive: true, force: true });
			rmSync(vol, { recursive: true, force: true });
		}
	});
});

describe('Ergebnis des Löschskripts', () => {
	it('liest die Zeile und prüft sie gegen die Erwartung', () => {
		const r = parsePurgeResult(
			'WIRD GELÖSCHT  /volume1/abt/A\n\nERGEBNIS probe abcd1234 3 0 0\nProbelauf: …'
		);
		expect(r).toEqual({ mode: 'probe', token: 'abcd1234', ok: 3, skipped: 0, failed: 0 });
		expect(parsePurgeResult('ERGEBNIS lock abcd1234 3 0 0')).toBeNull();
		const exp = { mode: 'delete' as const, token: 'abcd1234', count: 3 };
		expect(purgeProblems({ ...r!, mode: 'delete' }, exp)).toEqual([]);
		expect(purgeProblems(r!, exp)[0]).toContain('„probe“');
		expect(purgeProblems({ ...r!, mode: 'delete', token: 'ffff0000' }, exp)[0]).toContain(
			'anderen Skript'
		);
		expect(
			purgeProblems({ mode: 'delete', token: 'abcd1234', ok: 2, skipped: 1, failed: 0 }, exp)
		).toHaveLength(2);
	});

	it('führt Schritt für Schritt', () => {
		const plan = { problems: 0, token: 'abcd1234' };
		const s = { token: null, probeAt: null, purgedAt: null, checkedAt: null };
		expect(currentPurgeStep(s, { ...plan, problems: 1 })).toBe(1);
		expect(currentPurgeStep(s, plan)).toBe(2);
		expect(currentPurgeStep({ ...s, token: 'ffff0000' }, plan)).toBe(2);
		expect(currentPurgeStep({ ...s, token: 'abcd1234' }, plan)).toBe(3);
		expect(currentPurgeStep({ ...s, token: 'abcd1234', probeAt: new Date() }, plan)).toBe(4);
		const purged = { ...s, token: 'abcd1234', probeAt: new Date(), purgedAt: new Date() };
		// Nach dem Löschen zählt der festgehaltene Stand, auch wenn sich der Plan ändert
		expect(currentPurgeStep(purged, { problems: 2, token: 'eeee1111' })).toBe(5);
		expect(currentPurgeStep({ ...purged, checkedAt: new Date() }, plan)).toBe(6);
	});
});
