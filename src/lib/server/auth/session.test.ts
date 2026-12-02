import { describe, expect, it } from 'vitest';
import { hashToken, IDLE_MS, isExpired, newToken } from './session.ts';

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
});
