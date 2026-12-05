import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	appendFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
	ACL_PERMS,
	aclAccount,
	areaFolderName,
	buildMoveScript,
	currentMoveStep,
	groupName,
	groupPowerShell,
	groupSlug,
	psQuote,
	isScriptSafePath,
	missingNasSettings,
	parseExtraEntries,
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
			domain: 'FIRMA-A',
			extraEntries:
				' group:FIRMA-A\\Domain Admins   voll \r\n\ngroup:administrators voll\nuser:FIRMA-A\\svc-sicherung lesen'
		});
		expect(r.errors).toEqual({});
		expect(r.settings).toEqual({
			volume: '/volume1',
			share: 'sonderdaten',
			accountFormat: 'backslash',
			domain: 'FIRMA-A',
			groupPattern: 'fs-ablage-{bereich}-{recht}',
			extraEntries:
				'group:FIRMA-A\\Domain Admins voll\ngroup:administrators voll\nuser:FIRMA-A\\svc-sicherung lesen',
			lockPrincipal: ''
		});
		expect(missingNasSettings(r.settings)).toEqual([]);
		// Ohne Eintrag mit Vollzugriff käme die Verwaltung nicht mehr an die Ordner
		expect(missingNasSettings({ ...r.settings, extraEntries: 'group:x lesen' })).toEqual([
			'mindestens ein weiterer Eintrag mit „voll“ (zum Beispiel die Administratoren)'
		]);
	});

	it('liest die weiteren Einträge am Bereichsordner', () => {
		expect(
			parseExtraEntries('group:FIRMA-A\\Domain Admins voll\nuser:ina.beispiel@example.com ändern')
		).toEqual({
			entries: [
				{ principal: 'group:FIRMA-A\\Domain Admins', right: 'full' },
				{ principal: 'user:ina.beispiel@example.com', right: 'change' }
			],
			errors: []
		});
		expect(parseExtraEntries('').entries).toEqual([]);
		for (const bad of [
			'Domain Admins voll',
			'group:a:b voll',
			"group:a'b voll",
			'group:a alles',
			'group: voll',
			'group:a\tb voll'
		])
			expect(parseExtraEntries(bad).errors, bad).toHaveLength(1);
		expect(
			parseExtraEntries('group:a voll\nGROUP:A lesen'.replace('GROUP', 'group')).errors[0]
		).toContain('mehrfach');
		expect(
			parseExtraEntries(
				Array(11)
					.fill(0)
					.map((_, i) => `group:g${i} lesen`)
					.join('\n')
			).errors[0]
		).toContain('Höchstens 10');
		expect(parseNasSettings({ extraEntries: 'unsinn' }).errors.extraEntries).toBeDefined();
	});

	it('weist Unbrauchbares zurück', () => {
		const r = parseNasSettings({
			volume: '/etc',
			share: 'a/b',
			accountFormat: 'sonst',
			domain: 'x y; rm'
		});
		expect(Object.keys(r.errors).sort()).toEqual(['accountFormat', 'domain', 'share', 'volume']);
		expect(r.settings).toEqual({
			volume: '',
			share: '',
			accountFormat: '',
			domain: '',
			groupPattern: 'fs-ablage-{bereich}-{recht}',
			extraEntries: '',
			lockPrincipal: ''
		});
		expect(parseNasSettings({ share: '..' }).errors.share).toBeDefined();
		expect(parseNasSettings({ share: "a'b" }).errors.share).toBeDefined();
		expect(missingNasSettings(parseNasSettings(null).settings)).toHaveLength(5);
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

describe('Gruppen je Bereich', () => {
	it('prüft das Muster', () => {
		expect(parseNasSettings({ groupPattern: 'abl_{bereich}.{recht}' }).errors).toEqual({});
		expect(
			parseNasSettings({ groupPattern: 'ablage-{bereich}' }).errors.groupPattern
		).toBeDefined();
		expect(
			parseNasSettings({ groupPattern: '{bereich}-{recht}-{x}' }).errors.groupPattern
		).toBeDefined();
		expect(
			parseNasSettings({ groupPattern: "{bereich} {recht}'" }).errors.groupPattern
		).toBeDefined();
	});

	it('bildet Gruppennamen aus dem Bereichsnamen', () => {
		expect(groupSlug('Öffentlichkeit & Presse')).toBe('oeffentlichkeit-presse');
		expect(groupSlug('  Café – Küche/Straße ')).toBe('cafe-kueche-strasse');
		expect(groupSlug('???')).toBe('');
		expect(groupName('fs-ablage-{bereich}-{recht}', 'Finanzen', 'change')).toBe(
			'fs-ablage-finanzen-aendern'
		);
		expect(groupName('fs-ablage-{bereich}-{recht}', 'Finanzen', 'read')).toBe(
			'fs-ablage-finanzen-lesen'
		);
		expect(groupName('fs-ablage-{bereich}-{recht}', '???', 'read')).toBeNull();
	});

	it('schreibt PowerShell-Befehle mit sicheren Anführungszeichen', () => {
		expect(
			groupPowerShell([
				{ name: 'fs-a-lesen', description: "Bereich 'A'", members: ['ina.beispiel', 'max.muster'] },
				{ name: 'fs-b-lesen', description: 'B', members: [] }
			])
		).toBe(
			[
				"New-ADGroup -Name 'fs-a-lesen' -SamAccountName 'fs-a-lesen' -GroupScope Global -GroupCategory Security -Description 'Bereich ''A'''",
				"Add-ADGroupMember -Identity 'fs-a-lesen' -Members 'ina.beispiel', 'max.muster'",
				"New-ADGroup -Name 'fs-b-lesen' -SamAccountName 'fs-b-lesen' -GroupScope Global -GroupCategory Security -Description 'B'"
			].join('\n')
		);
	});
});

describe('Werte für PowerShell', () => {
	it('lässt keinen Wert aus den Anführungszeichen ausbrechen', () => {
		expect(psQuote("Bereich 'A'")).toBe("'Bereich ''A'''");
		// PowerShell liest auch typografische Anführungszeichen als einfaches Anführungszeichen
		expect(psQuote('X\u2019; Start-Process calc; \u2018')).toBe("'X''; Start-Process calc; '''");
		expect(psQuote('a\u201ab\u201bc')).toBe("'a''b''c'");
		// Ein Wert beendet nie die Zeile
		expect(psQuote('a\nRemove-ADGroup x\r\u2028b')).toBe("'a Remove-ADGroup x  b'");
		// Sonst bleibt der Text, wie er ist
		expect(psQuote('Einkauf & Lager „Süd“ $(x) `y`')).toBe("'Einkauf & Lager „Süd“ $(x) `y`'");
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
		title: 'Finanzen',
		token: 'ab12cd34',
		areas: [
			{
				name: 'Finanzen',
				folder: dst,
				rights: [
					{ principal: 'group:FIRMA-A\\fs-ablage-finanzen-aendern', right: 'change' },
					{ principal: 'group:FIRMA-A\\nachlese', right: 'read' },
					{ principal: 'group:FIRMA-A\\Domain Admins', right: 'full' }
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
	// Rechte je Pfad: Datei mit den eigenen Einträgen, daneben eine Marke „erbt nicht“.
	// Solange ein Pfad erbt, zeigt -get zusätzlich einen geerbten Eintrag (level:1).
	const acl = join(root, 'acl');
	mkdirSync(acl);
	const aclFile = (path: string) => join(acl, createHash('md5').update(path).digest('hex'));
	const own = (path: string) =>
		existsSync(aclFile(path)) ? readFileSync(aclFile(path), 'utf8').trim().split('\n') : [];
	const fake = [
		'#!/bin/sh',
		`f="${acl}/$(printf '%s' "$2" | md5sum | cut -d' ' -f1)"`,
		'case "$1" in',
		'  -get)',
		'    echo "ACL version: 1"',
		'    if [ -f "$f.single" ]; then echo "Archive: has_ACL,is_support_ACL"; else echo "Archive: is_inherit,has_ACL,is_support_ACL"; fi',
		'    echo "Owner: [root(user)]"; echo "---------------------"',
		'    i=0',
		'    if [ -f "$f" ]; then while IFS= read -r l; do printf "\\t [%s] %s (level:0)\\n" "$i" "$l"; i=$((i+1)); done < "$f"; fi',
		`    [ -f "$f.single" ] || printf "\\t [%s] %s (level:1)\\n" "$i" 'group:FIRMA-A\\Alle:allow:r-x---a-R-c--:fd--'`,
		'    ;;',
		'  -add) printf "%s\\n" "$3" >> "$f" ;;',
		'  -del-archive) [ "$3" = "is_inherit" ] && : > "$f.single" ;;',
		'  -enforce-inherit) rm -f "$f" "$f.single" ;;',
		'  *) exit 1 ;;',
		'esac',
		''
	].join('\n');
	writeFileSync(join(bin, 'synoacltool'), fake, { mode: 0o755 });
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
		expect(built.rights).toBe(3);
		expect(built.script).toContain(
			`'group:FIRMA-A\\fs-ablage-finanzen-aendern' ${ACL_PERMS.change}`
		);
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
		expect(out).toContain('RECHT        group:FIRMA-A\\fs-ablage-finanzen-aendern');
		// Ein Rückstrich vor „n“ wird nicht zum Zeilenumbruch
		expect(out).toContain('group:FIRMA-A\\nachlese');
		expect(existsSync(dst)).toBe(false);
		expect(existsSync(join(src, 'Finanzen', odd))).toBe(true);
		expect(readdirSync(acl)).toEqual([]);
	});

	it('verschiebt, setzt Rechte, schreibt die Liesmich-Datei; ein zweiter Lauf ändert nichts mehr', () => {
		expect(run('run').result).toMatchObject({
			ok: 2,
			missing: 0,
			blocked: 0,
			failed: 0,
			rights: 3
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
		// Der Bereichsordner erbt nichts mehr und hat genau die drei Einträge
		expect(existsSync(`${aclFile(dst)}.single`)).toBe(true);
		expect(own(dst)).toEqual([
			`group:FIRMA-A\\fs-ablage-finanzen-aendern:allow:${ACL_PERMS.change}:fd--`,
			`group:FIRMA-A\\nachlese:allow:${ACL_PERMS.read}:fd--`,
			`group:FIRMA-A\\Domain Admins:allow:${ACL_PERMS.full}:fd--`
		]);
		// Ein verschobener Unterordner bringt eigene Rechte mit: Der zweite Lauf räumt sie weg
		const deep = join(dst, 'Quelle', 'Finanzen', 'Alt', 'Tief');
		writeFileSync(aclFile(deep), 'group:FIRMA-A\\alt-rw:allow:rwxpdDaARWcCo:fd--\n');
		expect(run('run').result).toMatchObject({ ok: 2, failed: 0, rights: 3 });
		expect(own(dst)).toHaveLength(3);
		expect(own(deep)).toEqual([]);
	});

	it('Prüfung bestätigt das Ergebnis und meldet, was noch in der Quelle liegt', () => {
		expect(run('check').result).toMatchObject({ ok: 2, missing: 0, failed: 0, rights: 3 });
		// Eigene Rechte an einem verschobenen Ordner, ein fremder Eintrag am Bereichsordner
		// und eine wieder eingeschaltete Vererbung fallen auf
		const deep = join(dst, 'Quelle', 'Finanzen', 'Alt', 'Tief');
		writeFileSync(aclFile(deep), 'group:FIRMA-A\\alt-rw:allow:rwxpdDaARWcCo:fd--\n');
		const withOwn = run('check');
		expect(withOwn.result).toMatchObject({ ok: 2, failed: 1 });
		expect(withOwn.out).toContain(`EIGENE RECHTE ${deep}`);
		rmSync(aclFile(deep));
		appendFileSync(aclFile(dst), 'group:FIRMA-A\\fremd:allow:r-x---a-R-c--:fd--\n');
		const extra = run('check');
		expect(extra.result).toMatchObject({ failed: 1 });
		expect(extra.out).toContain('RECHT ZU VIEL group:FIRMA-A\\fremd:allow:r-x---a-R-c--:fd--');
		writeFileSync(aclFile(dst), own(dst).slice(0, 3).join('\n') + '\n');
		rmSync(`${aclFile(dst)}.single`);
		const inherits = run('check');
		// geerbter Eintrag vom Hauptordner und die Vererbung selbst
		expect(inherits.result).toMatchObject({ failed: 2 });
		expect(inherits.out).toContain(`ERBT NOCH    ${dst}`);
		writeFileSync(`${aclFile(dst)}.single`, '');
		expect(run('check').result).toMatchObject({ ok: 2, failed: 0, rights: 3 });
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

	it('verschiebt nichts, wenn eine Gruppe nicht eingetragen werden kann', () => {
		writeFileSync(join(bin, 'synoacltool'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
		const other = buildMoveScript({
			title: 'Finanzen',
			token: 'ab12cd34',
			areas: [
				{
					name: 'Einkauf',
					folder: join(root, 'ablage', 'Einkauf'),
					rights: [{ principal: 'group:FIRMA-A\\gibt-es-nicht', right: 'change' }],
					readme: 'x',
					items: [
						{
							from: join(src, 'Finanzen', 'bleibt.txt'),
							to: join(root, 'ablage', 'Einkauf', 'bleibt.txt')
						}
					]
				}
			]
		});
		writeFileSync(file, other.script);
		let out = '';
		try {
			run('run');
		} catch (e) {
			out = String((e as { stdout?: string }).stdout);
		}
		expect(out).toContain('ABBRUCH');
		expect(parseResultLine(out)).toMatchObject({ ok: 0, failed: 1, rights: 0 });
		expect(existsSync(join(src, 'Finanzen', 'bleibt.txt'))).toBe(true);
	});

	it('verlangt einen gültigen Aufruf', () => {
		expect(() => run('weg')).toThrow();
	});
});
