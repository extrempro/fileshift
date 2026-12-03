import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
	ACL_PERMS,
	aclAccount,
	areaFolderName,
	buildMoveScript,
	currentMoveStep,
	isScriptSafePath,
	missingNasSettings,
	nasPathOfUnc,
	parseNasSettings,
	parseResultLine,
	resultProblems,
	shQuote,
	type MoveState
} from './share-move.ts';

describe('Einstellungen zur NAS', () => {
	it('nimmt gültige Angaben an', () => {
		const r = parseNasSettings({
			volume: ' /volume1/ ',
			share: 'sonderdaten',
			accountFormat: 'backslash',
			domain: 'FIRMA-A'
		});
		expect(r.errors).toEqual({});
		expect(r.settings).toEqual({
			volume: '/volume1',
			share: 'sonderdaten',
			accountFormat: 'backslash',
			domain: 'FIRMA-A'
		});
		expect(missingNasSettings(r.settings)).toEqual([]);
	});

	it('weist Unbrauchbares zurück', () => {
		const r = parseNasSettings({
			volume: '/etc',
			share: 'a/b',
			accountFormat: 'sonst',
			domain: 'x y; rm'
		});
		expect(Object.keys(r.errors).sort()).toEqual(['accountFormat', 'domain', 'share', 'volume']);
		expect(r.settings).toEqual({ volume: '', share: '', accountFormat: '', domain: '' });
		expect(parseNasSettings({ share: '..' }).errors.share).toBeDefined();
		expect(parseNasSettings({ share: "a'b" }).errors.share).toBeDefined();
		expect(missingNasSettings(parseNasSettings(null).settings)).toHaveLength(4);
	});
});

describe('Pfade und Namen', () => {
	it('leitet den Pfad der Quelle auf der NAS aus dem UNC-Pfad ab', () => {
		expect(nasPathOfUnc('/volume1', '\\\\nas-a\\abteilungen')).toBe('/volume1/abteilungen');
		expect(nasPathOfUnc('/volume1', '\\\\nas-a\\abteilungen\\sub')).toBe(
			'/volume1/abteilungen/sub'
		);
		expect(nasPathOfUnc('', '\\\\nas-a\\abteilungen')).toBeNull();
		expect(nasPathOfUnc('/volume1', '\\\\nas-a')).toBeNull();
		expect(nasPathOfUnc('/volume1', '\\\\nas-a\\..')).toBeNull();
	});

	it('macht aus dem Bereichsnamen einen Ordnernamen', () => {
		expect(areaFolderName('Finanzen')).toBe('Finanzen');
		expect(areaFolderName(" Ein/kauf: 'A' ")).toBe('Ein kauf A');
		expect(areaFolderName('Technik. ')).toBe('Technik');
		expect(areaFolderName('///')).toBe('Bereich');
	});

	it('schreibt Werte sicher für die Shell', () => {
		expect(shQuote('a b')).toBe("'a b'");
		expect(shQuote("it's $HOME `x`")).toBe("'it'\\''s $HOME `x`'");
	});

	it('erkennt Namen, die das Skript nicht schreiben kann', () => {
		expect(isScriptSafePath('Ordner/Datei mit Leerzeichen & $.txt')).toBe(true);
		expect(isScriptSafePath('Ordner/Zeile\numbruch.txt')).toBe(false);
		expect(isScriptSafePath('a/../b')).toBe(false);
		expect(isScriptSafePath('')).toBe(false);
	});

	it('schreibt Konten in der Form der NAS', () => {
		expect(aclAccount('backslash', 'FIRMA-A', 'ina.beispiel')).toBe('FIRMA-A\\ina.beispiel');
		expect(aclAccount('at', 'example.com', 'ina.beispiel')).toBe('ina.beispiel@example.com');
		expect(aclAccount('', 'FIRMA-A', 'ina')).toBeNull();
		expect(aclAccount('at', 'example.com', "ina'; rm -rf /")).toBeNull();
	});
});

describe('Ergebniszeile', () => {
	const expected = { mode: 'run' as const, token: 'ab12cd34', count: 3, rights: 2 };

	it('liest die letzte Zeile der Ausgabe', () => {
		const r = parseResultLine('FEHLT  /x\n\nERGEBNIS run ab12cd34 3 0 0 0 2\n');
		expect(r).toEqual({
			mode: 'run',
			token: 'ab12cd34',
			ok: 3,
			missing: 0,
			blocked: 0,
			failed: 0,
			rights: 2
		});
		expect(parseResultLine('ERGEBNIS run ab12cd34 3 0 0')).toBeNull();
		expect(parseResultLine('ERGEBNIS lösch ab12cd34 3 0 0 0 2')).toBeNull();
		expect(parseResultLine('')).toBeNull();
	});

	it('nimmt nur an, was zur Erwartung passt', () => {
		const ok = parseResultLine('ERGEBNIS run ab12cd34 3 0 0 0 2')!;
		expect(resultProblems(ok, expected)).toEqual([]);
		expect(resultProblems({ ...ok, mode: 'probe' }, expected)).toHaveLength(1);
		expect(resultProblems({ ...ok, token: 'ffffffff' }, expected)[0]).toContain('anderen Skript');
		expect(resultProblems({ ...ok, ok: 2, missing: 1 }, expected)).toEqual([
			'2 von 3 Einträgen sind in Ordnung.',
			'1 Einträge fehlen in der Quelle.'
		]);
		expect(resultProblems({ ...ok, rights: 1 }, expected)).toEqual([
			'1 von 2 Rechten sind gesetzt.'
		]);
		// Im Probelauf werden keine Rechte gesetzt
		const probe = parseResultLine('ERGEBNIS probe ab12cd34 3 0 0 0 0')!;
		expect(resultProblems(probe, { ...expected, mode: 'probe' })).toEqual([]);
	});
});

describe('currentMoveStep', () => {
	const none: MoveState = {
		snapshotAt: null,
		token: null,
		probeAt: null,
		runAt: null,
		checkAt: null,
		doneAt: null
	};
	const t = new Date();
	const plan = { problems: 0, token: 'ab12cd34' };

	it('geht der Reihe nach', () => {
		expect(currentMoveStep(none, { ...plan, problems: 2 })).toBe(1);
		expect(currentMoveStep(none, plan)).toBe(2);
		expect(currentMoveStep({ ...none, snapshotAt: t }, plan)).toBe(3);
		const kept = { ...none, snapshotAt: t, token: 'ab12cd34' };
		expect(currentMoveStep(kept, plan)).toBe(4);
		expect(currentMoveStep({ ...kept, probeAt: t }, plan)).toBe(5);
		expect(currentMoveStep({ ...kept, probeAt: t, runAt: t }, plan)).toBe(6);
		expect(currentMoveStep({ ...kept, probeAt: t, runAt: t, checkAt: t }, plan)).toBe(7);
		expect(currentMoveStep({ ...kept, doneAt: t }, plan)).toBe(8);
	});

	it('geht zurück zu Schritt 3, wenn sich die Liste vor dem Verschieben ändert; danach nicht mehr', () => {
		const kept = { ...none, snapshotAt: t, token: 'ab12cd34', probeAt: t };
		expect(currentMoveStep(kept, { problems: 0, token: 'ffffffff' })).toBe(3);
		expect(currentMoveStep({ ...kept, runAt: t }, { problems: 3, token: 'ffffffff' })).toBe(6);
	});
});

describe('Skript', () => {
	const root = mkdtempSync(join(tmpdir(), 'fileshift-move-'));
	afterAll(() => rmSync(root, { recursive: true, force: true }));
	const src = join(root, 'quelle');
	const dst = join(root, 'ablage', 'Finanzen');
	const odd = "Jahr's Abschluss $HOME `x` & (alt).mdb";
	mkdirSync(join(src, 'Finanzen', 'Alt', 'Tief'), { recursive: true });
	writeFileSync(join(src, 'Finanzen', odd), 'a');
	writeFileSync(join(src, 'Finanzen', 'Alt', 'Tief', 'b.txt'), 'b');
	writeFileSync(join(src, 'Finanzen', 'bleibt.txt'), 'c');

	const built = buildMoveScript({
		waveName: 'Welle 1',
		token: 'ab12cd34',
		areas: [
			{
				name: 'Finanzen',
				folder: dst,
				rights: [
					{ account: 'FIRMA-A\\ina.beispiel', right: 'change' },
					{ account: 'FIRMA-A\\nina.muster', right: 'read' }
				],
				readme: 'Zeile 1\nFILESHIFT_LIESMICH_0\n$(echo nein)',
				items: [
					{ from: join(src, 'Finanzen', odd), to: join(dst, 'Quelle', 'Finanzen', odd) },
					{ from: join(src, 'Finanzen', 'Alt'), to: join(dst, 'Quelle', 'Finanzen', 'Alt') }
				]
			}
		]
	});
	const file = join(root, 'skript.sh');
	writeFileSync(file, built.script);

	// Nachbau von synoacltool und id: Das Skript verlangt Root und setzt Rechte mit dem Werkzeug der NAS
	const bin = join(root, 'bin');
	mkdirSync(bin);
	const acl = join(root, 'acl.txt');
	writeFileSync(
		join(bin, 'synoacltool'),
		`#!/bin/sh\nif [ "$1" = "-get" ]; then cat "${acl}" 2>/dev/null; exit 0; fi\nif [ "$1" = "-add" ]; then printf '%s\\n' "$3" >> "${acl}"; exit 0; fi\nexit 1\n`,
		{ mode: 0o755 }
	);
	writeFileSync(join(bin, 'id'), '#!/bin/sh\necho 0\n', { mode: 0o755 });
	const run = (mode: string) => {
		const out = execFileSync('sh', [file, mode], {
			env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
			encoding: 'utf8'
		});
		return { out, result: parseResultLine(out) };
	};

	it('zählt Einträge und Rechte', () => {
		expect(built.count).toBe(2);
		expect(built.rights).toBe(2);
		expect(built.script).toContain(`'user:FIRMA-A\\ina.beispiel' ${ACL_PERMS.change}`);
	});

	it('Probelauf ändert nichts', () => {
		const { out, result } = run('probe');
		expect(result).toMatchObject({
			mode: 'probe',
			ok: 2,
			missing: 0,
			blocked: 0,
			failed: 0,
			rights: 0
		});
		expect(out).toContain('RECHT        user:FIRMA-A\\ina.beispiel');
		// Ein Rückstrich vor „n“ wird nicht zum Zeilenumbruch
		expect(out).toContain('user:FIRMA-A\\nina.muster');
		expect(existsSync(dst)).toBe(false);
		expect(existsSync(join(src, 'Finanzen', odd))).toBe(true);
		expect(existsSync(acl)).toBe(false);
	});

	it('verschiebt, setzt Rechte, schreibt die Liesmich-Datei; ein zweiter Lauf ändert nichts mehr', () => {
		expect(run('run').result).toMatchObject({
			ok: 2,
			missing: 0,
			blocked: 0,
			failed: 0,
			rights: 2
		});
		expect(readFileSync(join(dst, 'Quelle', 'Finanzen', odd), 'utf8')).toBe('a');
		expect(readFileSync(join(dst, 'Quelle', 'Finanzen', 'Alt', 'Tief', 'b.txt'), 'utf8')).toBe('b');
		expect(existsSync(join(src, 'Finanzen', odd))).toBe(false);
		expect(existsSync(join(src, 'Finanzen', 'Alt'))).toBe(false);
		expect(readFileSync(join(src, 'Finanzen', 'bleibt.txt'), 'utf8')).toBe('c');
		// Der Text der Liesmich-Datei wird nicht ausgeführt und beendet das Skript nicht vorzeitig
		expect(readFileSync(join(dst, '_LIESMICH.txt'), 'utf8')).toBe(
			'Zeile 1\n FILESHIFT_LIESMICH_0\n$(echo nein)\n'
		);
		expect(readFileSync(acl, 'utf8').trim().split('\n')).toEqual([
			`user:FIRMA-A\\ina.beispiel:allow:${ACL_PERMS.change}:fd--`,
			`user:FIRMA-A\\nina.muster:allow:${ACL_PERMS.read}:fd--`
		]);
		expect(run('run').result).toMatchObject({ ok: 2, failed: 0, rights: 2 });
		expect(readFileSync(acl, 'utf8').trim().split('\n')).toHaveLength(2);
	});

	it('Prüfung bestätigt das Ergebnis und meldet, was noch in der Quelle liegt', () => {
		expect(run('check').result).toMatchObject({ ok: 2, missing: 0, failed: 0, rights: 2 });
		mkdirSync(join(src, 'Finanzen', 'Alt'));
		const again = run('check');
		expect(again.result).toMatchObject({ ok: 1, missing: 1 });
		expect(again.out).toContain('NOCH IN DER QUELLE');
	});

	it('überschreibt nichts am Ziel', () => {
		rmSync(join(src, 'Finanzen', 'Alt'), { recursive: true });
		writeFileSync(join(src, 'Finanzen', odd), 'neu');
		const r = run('run');
		expect(r.result).toMatchObject({ ok: 1, blocked: 1 });
		expect(readFileSync(join(dst, 'Quelle', 'Finanzen', odd), 'utf8')).toBe('a');
		expect(readFileSync(join(src, 'Finanzen', odd), 'utf8')).toBe('neu');
	});

	it('verlangt einen gültigen Aufruf', () => {
		expect(() => run('weg')).toThrow();
	});
});
