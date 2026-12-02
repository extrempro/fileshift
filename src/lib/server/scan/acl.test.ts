import { describe, expect, it } from 'vitest';
import { aclDepth, parseSmbcacls, readSmbCredentials, uncToService } from './acl.ts';

const NUMERIC = `REVISION:1
CONTROL:0x9404
OWNER:S-1-5-21-1-2-3-500
GROUP:S-1-5-21-1-2-3-513
ACL:S-1-5-21-1-2-3-1104:0/0x3/0x001f01ff
ACL:S-1-5-21-1-2-3-1105:0/0x13/0x001301bf
ACL:S-1-5-21-1-2-3-1106:0/0x13/0x001200a9
ACL:S-1-5-21-1-2-3-1107:1/0x3/0x00000002
`;

const TEXT = `REVISION:1
CONTROL:SR|DI|DP
OWNER:EXAMPLE\\admin
ACL:S-1-5-21-1-2-3-1104:ALLOWED/OI|CI|I/FULL
ACL:S-1-5-32-545:ALLOWED/OI|CI|I/READ
ACL:EXAMPLE\\ohne-sid:ALLOWED/OI|CI/FULL
`;

describe('parseSmbcacls', () => {
	it('liest die numerische Form', () => {
		const acl = parseSmbcacls(NUMERIC);
		expect(acl.protected).toBe(true);
		expect(acl.explicit).toBe(true);
		expect(acl.entries).toEqual([
			{ sid: 'S-1-5-21-1-2-3-1104', type: 'allow', inherited: false, right: 'full' },
			{ sid: 'S-1-5-21-1-2-3-1105', type: 'allow', inherited: true, right: 'change' },
			{ sid: 'S-1-5-21-1-2-3-1106', type: 'allow', inherited: true, right: 'read' },
			{ sid: 'S-1-5-21-1-2-3-1107', type: 'deny', inherited: false, right: 'change' }
		]);
	});

	it('liest die Textform und erkennt rein geerbte Rechte', () => {
		const acl = parseSmbcacls(TEXT);
		expect(acl.protected).toBe(false);
		expect(acl.explicit).toBe(false);
		expect(acl.entries.map((e) => [e.sid, e.right, e.inherited])).toEqual([
			['S-1-5-21-1-2-3-1104', 'full', true],
			['S-1-5-32-545', 'read', true]
		]);
	});

	it('leere oder fremde Ausgabe ergibt keine Einträge', () => {
		expect(parseSmbcacls('')).toEqual({ entries: [], explicit: false, protected: false });
		expect(parseSmbcacls('NT_STATUS_ACCESS_DENIED').entries).toEqual([]);
	});
});

describe('Hilfen', () => {
	it('uncToService', () => {
		expect(uncToService('\\\\nas-a\\abteilungen')).toEqual({
			service: '//nas-a/abteilungen',
			prefix: ''
		});
		expect(uncToService('\\\\nas-a\\daten\\abt\\fin')).toEqual({
			service: '//nas-a/daten',
			prefix: 'abt/fin'
		});
		expect(uncToService('\\\\nas-a')).toBeNull();
	});

	it('aclDepth: Standard 3, nur 0–10', () => {
		expect(aclDepth(null)).toBe(3);
		expect(aclDepth({ depth: 5 })).toBe(5);
		expect(aclDepth({ depth: 50 })).toBe(3);
	});

	it('Zugangsdaten nur vollständig', () => {
		expect(readSmbCredentials({})).toBeNull();
		expect(
			readSmbCredentials({ NAS_READ_USER: 'svc', NAS_READ_PASSWORD: 'x', NAS_DOMAIN: 'EXAMPLE' })
		).toEqual({
			user: 'svc',
			password: 'x',
			domain: 'EXAMPLE'
		});
	});
});
