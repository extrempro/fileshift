import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { certThumbprints, identityFromClaims, readEntraEnv, safeReturnTo } from './entra.ts';

const TENANT = '00000000-0000-4000-8000-000000000001';
const OID = '00000000-0000-4000-8000-0000000000aa';

describe('readEntraEnv', () => {
	it('Platzhalter aus der Vorlage gelten als nicht eingerichtet', () => {
		const zero = '00000000-0000-0000-0000-000000000000';
		const files = { ENTRA_CERT_FILE: '/run/secrets/c', ENTRA_KEY_FILE: '/run/secrets/k' };
		expect(readEntraEnv({ ENTRA_TENANT_ID: zero, ENTRA_CLIENT_ID: TENANT, ...files })).toBeNull();
		expect(readEntraEnv({ ENTRA_TENANT_ID: TENANT, ENTRA_CLIENT_ID: zero, ...files })).toBeNull();
	});

	it('verlangt gültige GUIDs und beide Dateien', () => {
		expect(readEntraEnv({})).toBeNull();
		expect(
			readEntraEnv({
				ENTRA_TENANT_ID: TENANT,
				ENTRA_CLIENT_ID: 'kein-guid',
				ENTRA_CERT_FILE: '/run/secrets/c',
				ENTRA_KEY_FILE: '/run/secrets/k'
			})
		).toBeNull();
		expect(
			readEntraEnv({
				ENTRA_TENANT_ID: TENANT,
				ENTRA_CLIENT_ID: TENANT,
				ENTRA_CERT_FILE: '/run/secrets/c',
				ENTRA_KEY_FILE: '/run/secrets/k'
			})
		).toMatchObject({ tenantId: TENANT });
	});
});

describe('certThumbprints', () => {
	it('berechnet den SHA-256-Fingerabdruck base64url', () => {
		const pem = readFileSync(new URL('./testdaten/zertifikat.pem', import.meta.url), 'utf8');
		const t = certThumbprints(pem);
		expect(t.x5tS256).toBe('hAKCNfEfft3nJ2W8eOaPXTBrFz4Xdn-fKdgtevao9eY');
		expect(t.x5t).toMatch(/^[A-Za-z0-9_-]{27}$/);
	});
});

describe('identityFromClaims', () => {
	it('liest Objekt-ID, Name und Rollen', () => {
		const id = identityFromClaims(
			{
				oid: OID,
				tid: TENANT,
				name: 'Ina Beispiel',
				preferred_username: 'ina@example.com',
				roles: ['IT.Lesen']
			},
			TENANT
		);
		expect(id).toMatchObject({
			entraId: OID,
			displayName: 'Ina Beispiel',
			userPrincipalName: 'ina@example.com'
		});
	});

	it('lehnt fremden Tenant und fehlende Objekt-ID ab', () => {
		expect(() => identityFromClaims({ oid: OID, tid: OID }, TENANT)).toThrow('Falscher Tenant');
		expect(() => identityFromClaims({ tid: TENANT }, TENANT)).toThrow('Objekt-ID');
		expect(() => identityFromClaims(undefined, TENANT)).toThrow();
	});
});

describe('safeReturnTo', () => {
	it('erlaubt nur relative Ziele', () => {
		expect(safeReturnTo('/it')).toBe('/it');
		expect(safeReturnTo('https://example.com')).toBe('/');
		expect(safeReturnTo('//example.com')).toBe('/');
		expect(safeReturnTo('/\\example.com')).toBe('/');
		expect(safeReturnTo('/it\nX')).toBe('/');
		expect(safeReturnTo(null)).toBe('/');
	});

	it('lässt nur druckbares ASCII durch (sonst scheitert die Weiterleitung)', () => {
		expect(safeReturnTo('/it/pruefbericht?suche=M%C3%BCller&seite=2')).toBe(
			'/it/pruefbericht?suche=M%C3%BCller&seite=2'
		);
		expect(safeReturnTo('/€uro')).toBe('/');
		expect(safeReturnTo('/a\u007fb')).toBe('/');
		expect(safeReturnTo('/a b')).toBe('/');
		expect(safeReturnTo('/a\tb')).toBe('/');
	});
});
