import { describe, expect, it } from 'vitest';
import {
	APP_ROLE_IT_ADMIN,
	APP_ROLE_IT_READ,
	canReleaseArea,
	canSeeIt,
	canWorkInArea,
	filterAppRoles,
	hasAnyAccess,
	homePath,
	isItAdmin,
	type Principal
} from './access.ts';

function principal(over: Partial<Principal> = {}): Principal {
	return {
		accountId: 'a',
		entraId: 'e',
		displayName: 'Ina Beispiel',
		userPrincipalName: 'ina@example.com',
		appRoles: [],
		areas: [],
		...over
	};
}

describe('Rollen', () => {
	it('IT-Verwaltung sieht und verwaltet die IT-Ansichten', () => {
		const p = principal({ appRoles: [APP_ROLE_IT_ADMIN] });
		expect(canSeeIt(p)).toBe(true);
		expect(isItAdmin(p)).toBe(true);
		expect(homePath(p)).toBe('/it');
	});

	it('IT-Lesen sieht, verwaltet aber nicht', () => {
		const p = principal({ appRoles: [APP_ROLE_IT_READ] });
		expect(canSeeIt(p)).toBe(true);
		expect(isItAdmin(p)).toBe(false);
	});

	it('ohne Anmeldung keine Rechte', () => {
		expect(canSeeIt(null)).toBe(false);
		expect(canWorkInArea(null, 'x')).toBe(false);
	});

	it('verantwortliche Person darf freigeben, Vertretung nicht', () => {
		const p = principal({
			areas: [
				{ areaId: 'fin', areaName: 'Finanzen', role: 'owner' },
				{ areaId: 'ctl', areaName: 'Controlling', role: 'deputy' }
			]
		});
		expect(canWorkInArea(p, 'fin')).toBe(true);
		expect(canWorkInArea(p, 'ctl')).toBe(true);
		expect(canWorkInArea(p, 'mkt')).toBe(false);
		expect(canReleaseArea(p, 'fin')).toBe(true);
		expect(canReleaseArea(p, 'ctl')).toBe(false);
		expect(homePath(p)).toBe('/bereich');
	});

	it('ohne Rolle und Bereich kein Zugriff', () => {
		expect(hasAnyAccess([], 0)).toBe(false);
		expect(hasAnyAccess([], 1)).toBe(true);
		expect(hasAnyAccess([APP_ROLE_IT_READ], 0)).toBe(true);
		expect(homePath(principal())).toBe('/kein-zugriff');
	});

	it('übernimmt nur bekannte App-Rollen', () => {
		expect(filterAppRoles([APP_ROLE_IT_ADMIN, 'Global.Admin', 3, APP_ROLE_IT_ADMIN])).toEqual([
			APP_ROLE_IT_ADMIN
		]);
		expect(filterAppRoles('IT.Verwaltung')).toEqual([]);
		expect(filterAppRoles(undefined)).toEqual([]);
	});
});
