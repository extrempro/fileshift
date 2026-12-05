import { describe, expect, it } from 'vitest';
import {
	hashToken,
	IDLE_MS,
	isExpired,
	IT_MAX_AGE_MS,
	MAX_AGE_MS,
	maxAgeFor,
	newToken
} from './session.ts';

describe('Sitzungen', () => {
	it('Token ist zufällig, gespeichert wird nur der Hash', () => {
		const a = newToken();
		expect(a).not.toBe(newToken());
		expect(a.length).toBeGreaterThanOrEqual(43);
		expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
		expect(hashToken(a)).not.toContain(a);
	});

	it('läuft nach Inaktivität oder Höchstdauer ab', () => {
		const now = Date.now();
		const future = new Date(now + 60_000);
		expect(isExpired({ lastActiveAt: new Date(now), expiresAt: future }, now)).toBe(false);
		expect(isExpired({ lastActiveAt: new Date(now - IDLE_MS), expiresAt: future }, now)).toBe(true);
		expect(isExpired({ lastActiveAt: new Date(now), expiresAt: new Date(now) }, now)).toBe(true);
	});

	it('gilt mit einer IT-Rolle höchstens 12 Stunden, sonst 7 Tage', () => {
		expect(maxAgeFor(['IT.Verwaltung'])).toBe(IT_MAX_AGE_MS);
		expect(maxAgeFor(['IT.Lesen', 'Anderes'])).toBe(IT_MAX_AGE_MS);
		expect(maxAgeFor([])).toBe(MAX_AGE_MS);
		expect(IT_MAX_AGE_MS).toBe(12 * 60 * 60 * 1000);
		const now = Date.now();
		// Vor der Verkürzung angelegt: Ablauf in der Datenbank noch in sechs Tagen
		const old = {
			lastActiveAt: new Date(now),
			expiresAt: new Date(now + 6 * 24 * 60 * 60 * 1000),
			createdAt: new Date(now - 13 * 60 * 60 * 1000)
		};
		expect(isExpired({ ...old, appRoles: ['IT.Verwaltung'] }, now)).toBe(true);
		expect(isExpired({ ...old, appRoles: ['IT.Lesen'] }, now)).toBe(true);
		// Ohne IT-Rolle bleibt es bei 7 Tagen
		expect(isExpired({ ...old, appRoles: [] }, now)).toBe(false);
		expect(
			isExpired({ ...old, appRoles: ['IT.Verwaltung'], createdAt: new Date(now - 60_000) }, now)
		).toBe(false);
	});
});
