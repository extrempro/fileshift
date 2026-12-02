/**
 * Eigene Sitzungen in PostgreSQL. Im Cookie steht ein zufälliges Token,
 * in der Datenbank nur sein SHA-256. Abmelden nach 8 Stunden ohne Aktivität,
 * Höchstdauer 7 Tage.
 */
import { createHash, randomBytes } from 'node:crypto';
import { eq, lt, or } from 'drizzle-orm';
import { getDb } from '../db/index.ts';
import { accounts, areaRoles, areas, sessions } from '../db/schema.ts';
import type { AreaRoleKind, Principal } from './access.ts';

export const SESSION_COOKIE = '__Host-fileshift-sitzung';
export const IDLE_MS = 8 * 60 * 60 * 1000;
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** lastActiveAt nur schreiben, wenn älter als das. */
const TOUCH_INTERVAL_MS = 60 * 1000;

export function hashToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

export function newToken(): string {
	return randomBytes(32).toString('base64url');
}

/** Ist die Sitzung nach Inaktivität oder Höchstdauer abgelaufen? */
export function isExpired(s: { lastActiveAt: Date; expiresAt: Date }, now = Date.now()): boolean {
	return s.expiresAt.getTime() <= now || s.lastActiveAt.getTime() + IDLE_MS <= now;
}

export async function createSession(
	accountId: string,
	appRoles: string[]
): Promise<{ token: string; expiresAt: Date }> {
	const token = newToken();
	const expiresAt = new Date(Date.now() + MAX_AGE_MS);
	await getDb()
		.insert(sessions)
		.values({ id: hashToken(token), accountId, appRoles, expiresAt });
	return { token, expiresAt };
}

export async function loadAreas(accountId: string) {
	const rows = await getDb()
		.select({ areaId: areas.id, areaName: areas.name, role: areaRoles.role })
		.from(areaRoles)
		.innerJoin(areas, eq(areas.id, areaRoles.areaId))
		.where(eq(areaRoles.accountId, accountId));
	return rows.map((r) => ({ ...r, role: r.role as AreaRoleKind }));
}

/** Prüft das Token und liefert die Person mit Rollen, sonst null. */
export async function validateSession(
	token: string
): Promise<{ sessionId: string; principal: Principal } | null> {
	const id = hashToken(token);
	const db = getDb();
	const [row] = await db
		.select({ session: sessions, account: accounts })
		.from(sessions)
		.innerJoin(accounts, eq(accounts.id, sessions.accountId))
		.where(eq(sessions.id, id))
		.limit(1);
	if (!row) return null;
	if (isExpired(row.session) || !row.account.enabled) {
		await db.delete(sessions).where(eq(sessions.id, id));
		return null;
	}
	if (Date.now() - row.session.lastActiveAt.getTime() > TOUCH_INTERVAL_MS) {
		await db.update(sessions).set({ lastActiveAt: new Date() }).where(eq(sessions.id, id));
	}
	return {
		sessionId: id,
		principal: {
			accountId: row.account.id,
			entraId: row.account.entraId,
			displayName: row.account.displayName,
			userPrincipalName: row.account.userPrincipalName,
			appRoles: row.session.appRoles,
			areas: await loadAreas(row.account.id)
		}
	};
}

export async function deleteSession(sessionId: string): Promise<void> {
	await getDb().delete(sessions).where(eq(sessions.id, sessionId));
}

/** Abgelaufene Sitzungen löschen (Worker, regelmäßig). */
export async function purgeExpiredSessions(now = new Date()): Promise<void> {
	await getDb()
		.delete(sessions)
		.where(
			or(lt(sessions.expiresAt, now), lt(sessions.lastActiveAt, new Date(now.getTime() - IDLE_MS)))
		);
}
