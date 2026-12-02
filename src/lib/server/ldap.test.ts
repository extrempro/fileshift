import { describe, expect, it } from 'vitest';
import { escapeFilter, parseLdif, readLdapConfig, sidFromBuffer } from './ldap.ts';

/** S-1-5-21-1-2-3-1104 als objectSid */
function sidBuffer(...sub: number[]): Buffer {
	const b = Buffer.alloc(8 + sub.length * 4);
	b[0] = 1;
	b[1] = sub.length;
	b.writeUIntBE(5, 2, 6);
	sub.forEach((v, i) => b.writeUInt32LE(v, 8 + i * 4));
	return b;
}

describe('readLdapConfig', () => {
	it('nur LDAPS, Zugang fällt auf das Lesekonto der Freigabe zurück', () => {
		expect(readLdapConfig({})).toBeNull();
		expect(
			readLdapConfig({
				LDAP_URL: 'ldap://dc.example.com',
				NAS_READ_USER: 'svc',
				NAS_READ_PASSWORD: 'x'
			})
		).toBeNull();
		expect(readLdapConfig({ LDAP_URL: 'ldaps://dc.example.com' })).toBeNull();
		expect(
			readLdapConfig({
				LDAP_URL: 'ldaps://dc.example.com',
				NAS_DOMAIN: 'EXAMPLE',
				NAS_READ_USER: 'svc',
				NAS_READ_PASSWORD: 'x'
			})
		).toEqual({
			url: 'ldaps://dc.example.com',
			bindUser: 'EXAMPLE\\svc',
			bindPassword: 'x',
			caFile: null,
			baseDn: null
		});
		expect(
			readLdapConfig({
				LDAP_URL: 'ldaps://dc.example.com:636',
				LDAP_BIND_USER: 'ldap@example.com',
				LDAP_BIND_PASSWORD: 'y',
				LDAP_CA_FILE: '/run/secrets/ldap_ca',
				LDAP_BASE_DN: 'DC=example,DC=com',
				NAS_READ_USER: 'svc',
				NAS_READ_PASSWORD: 'x'
			})
		).toEqual({
			url: 'ldaps://dc.example.com:636',
			bindUser: 'ldap@example.com',
			bindPassword: 'y',
			caFile: '/run/secrets/ldap_ca',
			baseDn: 'DC=example,DC=com'
		});
	});
});

describe('Hilfen', () => {
	it('maskiert Sonderzeichen im Filter', () => {
		expect(escapeFilter('CN=Gruppe (alt)*,OU=A\\B,DC=example,DC=com')).toBe(
			'CN=Gruppe \\28alt\\29\\2a,OU=A\\5cB,DC=example,DC=com'
		);
	});

	it('wandelt eine binäre SID um', () => {
		expect(sidFromBuffer(sidBuffer(21, 1, 2, 3, 1104))).toBe('S-1-5-21-1-2-3-1104');
		expect(sidFromBuffer(Buffer.from([1, 2, 3]))).toBeNull();
		expect(sidFromBuffer(Buffer.concat([sidBuffer(21, 1), Buffer.from([0])]))).toBeNull();
	});
});

describe('parseLdif', () => {
	it('liest Einträge, Base64-Werte und überspringt Verweise und Seitenhinweise', () => {
		const sid = sidBuffer(21, 1, 2, 3, 2001).toString('base64');
		const ldif = [
			'dn: CN=Ina Beispiel,OU=Leute,DC=example,DC=com',
			'cn: Ina Beispiel',
			`objectSid:: ${sid}`,
			'objectClass: top',
			'objectClass: person',
			'',
			`dn:: ${Buffer.from('CN=Jörg Müller,OU=Leute,DC=example,DC=com').toString('base64')}`,
			`displayName:: ${Buffer.from('Jörg Müller').toString('base64')}`,
			'',
			'# refldap://example.com/CN=Configuration,DC=example,DC=com',
			'ref: ldap://example.com/DC=DomainDnsZones,DC=example,DC=com',
			'',
			'# pagedresults: cookie=',
			''
		].join('\n');
		const entries = parseLdif(ldif);
		expect(entries).toHaveLength(2);
		expect(entries[0].get('dn')).toEqual(['CN=Ina Beispiel,OU=Leute,DC=example,DC=com']);
		expect(entries[0].get('objectclass')).toEqual(['top', 'person']);
		expect(sidFromBuffer(entries[0].get('objectsid')![0] as Buffer)).toBe('S-1-5-21-1-2-3-2001');
		expect(entries[1].get('dn')).toEqual(['CN=Jörg Müller,OU=Leute,DC=example,DC=com']);
		expect(entries[1].get('displayname')).toEqual(['Jörg Müller']);
	});

	it('leere Ausgabe ergibt keine Einträge', () => {
		expect(parseLdif('')).toEqual([]);
	});
});
