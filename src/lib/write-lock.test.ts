import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
	DENY_PERMS,
	buildLockScript,
	currentLockStep,
	isLockMode,
	lockProblems,
	parseLockPrincipal,
	parseLockResult,
	type LockState
} from './write-lock.ts';

describe('Angaben', () => {
	it('prüft, wem das Schreiben verweigert wird', () => {
		expect(parseLockPrincipal(' group:FIRMA-A\\Domain Users ')).toEqual({
			value: 'group:FIRMA-A\\Domain Users',
			error: null
		});
		expect(parseLockPrincipal('')).toEqual({ value: '', error: null });
		for (const bad of ['Domain Users', 'group:a:b', "group:a'b", 'group:', 'gruppe:x'])
			expect(parseLockPrincipal(bad).error, bad).not.toBeNull();
		expect(isLockMode('unlock')).toBe(true);
		expect(isLockMode('run')).toBe(false);
	});

	it('liest die Ergebniszeile und vergleicht mit der Erwartung', () => {
		const r = parseLockResult('Ausgabe\nERGEBNIS lock ab12cd34 2 0 0\n')!;
		expect(r).toEqual({ mode: 'lock', token: 'ab12cd34', ok: 2, missing: 0, failed: 0 });
		expect(parseLockResult('ERGEBNIS lock ab12cd34 2 0')).toBeNull();
		expect(parseLockResult('ERGEBNIS run ab12cd34 2 0 0')).toBeNull();
		const want = { mode: 'lock' as const, token: 'ab12cd34', count: 2 };
		expect(lockProblems(r, want)).toEqual([]);
		expect(lockProblems(r, { ...want, mode: 'check' })[0]).toContain('erwartet wird „check“');
		expect(lockProblems(r, { ...want, token: 'ffffffff' })[0]).toContain('anderen Skript');
		expect(lockProblems({ ...r, ok: 1, missing: 1 }, want)).toEqual([
			'1 von 2 Ordnern sind in Ordnung.',
			'1 Ordner gibt es auf der NAS nicht.'
		]);
		expect(lockProblems({ ...r, ok: 1, failed: 1 }, want)[1]).toContain('1 Fehler');
	});

	it('führt durch die Schritte', () => {
		const t = new Date();
		const none: LockState = { token: null, probeAt: null, lockedAt: null, checkedAt: null };
		const plan = { problems: 0, token: 'ab12cd34' };
		expect(currentLockStep(none, { ...plan, problems: 1 })).toBe(1);
		expect(currentLockStep(none, plan)).toBe(2);
		const kept = { ...none, token: 'ab12cd34' };
		expect(currentLockStep(kept, plan)).toBe(3);
		// Ändern sich die Ordner vor dem Setzen, braucht es ein neues Skript
		expect(currentLockStep({ ...kept, probeAt: t }, { ...plan, token: 'ffffffff' })).toBe(2);
		expect(currentLockStep({ ...kept, probeAt: t }, plan)).toBe(4);
		expect(currentLockStep({ ...kept, probeAt: t, lockedAt: t }, plan)).toBe(5);
		// Steht der Schutz, gilt das festgehaltene Skript
		expect(
			currentLockStep({ ...kept, probeAt: t, lockedAt: t }, { problems: 2, token: 'ffffffff' })
		).toBe(5);
		expect(currentLockStep({ ...kept, probeAt: t, lockedAt: t, checkedAt: t }, plan)).toBe(6);
	});
});

describe('Skript', () => {
	const root = mkdtempSync(join(tmpdir(), 'fileshift-lock-'));
	afterAll(() => rmSync(root, { recursive: true, force: true }));
	const a = join(root, "Finanzen & 'Co' $HOME");
	const b = join(root, 'Marketing');
	mkdirSync(a);
	mkdirSync(b);
	const principal = 'group:FIRMA-A\\Domain Users';
	const built = buildLockScript({
		title: 'Finanzen',
		token: 'ab12cd34',
		principal,
		folders: [a, b]
	});
	const file = join(root, 'skript.sh');
	writeFileSync(file, built.script);

	// Nachbau von synoacltool: je Pfad eine Datei mit den eigenen Einträgen; -get zeigt davor
	// einen fremden eigenen Eintrag und danach einen geerbten
	const bin = join(root, 'bin');
	mkdirSync(bin);
	const acl = join(root, 'acl');
	mkdirSync(acl);
	const aclFile = (path: string) => join(acl, createHash('md5').update(path).digest('hex'));
	const own = (path: string) =>
		existsSync(aclFile(path))
			? readFileSync(aclFile(path), 'utf8').split('\n').filter(Boolean)
			: [];
	const fake = [
		'#!/bin/sh',
		`f="${acl}/$(printf '%s' "$2" | md5sum | cut -d' ' -f1)"`,
		'case "$1" in',
		'  -get)',
		'    echo "ACL version: 1"; echo "Archive: is_inherit,has_ACL,is_support_ACL"',
		'    echo "Owner: [root(user)]"; echo "---------------------"',
		`    printf "\\t [0] %s (level:0)\\n" 'group:FIRMA-A\\alt-rw:allow:rwxpdDaARWcCo:fd--'`,
		'    i=1',
		'    if [ -f "$f" ]; then while IFS= read -r l; do printf "\\t [%s] %s (level:0)\\n" "$i" "$l"; i=$((i+1)); done < "$f"; fi',
		// derselbe Eintrag, aber geerbt: zählt nicht als Schutz dieses Ordners
		`    printf "\\t [%s] %s (level:1)\\n" "$i" '${principal.replace('\\', '\\\\')}:deny:${DENY_PERMS}:fd--'`,
		'    ;;',
		'  -add) printf "%s\\n" "$3" >> "$f" ;;',
		// Nummer 0 ist der fremde Eintrag; die eigenen beginnen bei 1
		'  -del) n=$(($3)); [ "$n" -ge 1 ] || exit 1; sed -i "${n}d" "$f" ;;',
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
		return { out, result: parseLockResult(out) };
	};
	const entry = `${principal}:deny:${DENY_PERMS}:fd--`;

	it('nennt den Eintrag und zählt die Ordner', () => {
		expect(built.count).toBe(2);
		expect(built.entry).toBe(entry);
		expect(built.script).toContain(`folder ${"'" + a.replace(/'/g, `'\\''`) + "'"}`);
	});

	it('Probelauf ändert nichts', () => {
		const { out, result } = run('probe');
		expect(result).toEqual({ mode: 'probe', token: 'ab12cd34', ok: 2, missing: 0, failed: 0 });
		expect(out).toContain(`WIRD GESCHÜTZT   ${a}`);
		expect(own(a)).toEqual([]);
		// Vor dem Setzen meldet die Prüfung beide Ordner; der geerbte Eintrag zählt nicht
		expect(run('check').result).toMatchObject({ ok: 0, failed: 2 });
	});

	it('setzt den Eintrag einmal, auch bei wiederholtem Lauf', () => {
		expect(run('lock').result).toEqual({
			mode: 'lock',
			token: 'ab12cd34',
			ok: 2,
			missing: 0,
			failed: 0
		});
		expect(own(a)).toEqual([entry]);
		expect(run('lock').result).toMatchObject({ ok: 2, failed: 0 });
		expect(own(a)).toEqual([entry]);
		expect(own(b)).toEqual([entry]);
		expect(run('check').result).toMatchObject({ ok: 2, failed: 0 });
		expect(run('probe').out).toContain(`SCHON GESCHÜTZT  ${b}`);
	});

	it('meldet einen Ordner, den es nicht gibt', () => {
		rmSync(b, { recursive: true });
		const r = run('check');
		expect(r.result).toMatchObject({ ok: 1, missing: 1, failed: 0 });
		expect(r.out).toContain(`FEHLT        ${b}`);
	});

	it('nimmt den Eintrag wieder weg und lässt alles andere stehen', () => {
		// ein doppelter Eintrag wird mit entfernt
		writeFileSync(
			aclFile(a),
			`${entry}\ngroup:FIRMA-A\\bleibt:allow:r-x---a-R-c--:fd--\n${entry}\n`
		);
		// ein umgezogener Ordner zählt beim Aufheben als erledigt
		expect(run('unlock').result).toEqual({
			mode: 'unlock',
			token: 'ab12cd34',
			ok: 2,
			missing: 0,
			failed: 0
		});
		expect(own(a)).toEqual(['group:FIRMA-A\\bleibt:allow:r-x---a-R-c--:fd--']);
		expect(run('unlock').result).toMatchObject({ ok: 2, failed: 0 });
	});

	it('verlangt einen gültigen Aufruf', () => {
		expect(() => run('weg')).toThrow();
	});
});
