/**
 * Rollen und Rechte (docs/spec.md, Abschnitt 3).
 *
 * - IT-Rollen kommen als App-Rollen aus Entra (Claim „roles“ im ID-Token).
 * - Bereichsrollen (verantwortlich, Vertretung) vergibt fileshift selbst.
 * Alle Prüfungen laufen serverseitig über die Funktionen in dieser Datei.
 */

/** Werte der App-Rollen in der App-Registrierung (Manifest „appRoles“). */
export const APP_ROLE_IT_ADMIN = 'IT.Verwaltung';
export const APP_ROLE_IT_READ = 'IT.Lesen';

export type AreaRoleKind = 'owner' | 'deputy';

export interface AreaMembership {
	areaId: string;
	areaName: string;
	role: AreaRoleKind;
}

export interface Principal {
	accountId: string;
	entraId: string;
	displayName: string;
	userPrincipalName: string;
	appRoles: string[];
	areas: AreaMembership[];
}

export function isItAdmin(p: Principal | null): boolean {
	return !!p && p.appRoles.includes(APP_ROLE_IT_ADMIN);
}

/** Darf die IT-Ansichten sehen (lesen oder verwalten). */
export function canSeeIt(p: Principal | null): boolean {
	return !!p && (p.appRoles.includes(APP_ROLE_IT_ADMIN) || p.appRoles.includes(APP_ROLE_IT_READ));
}

export function areaRole(p: Principal | null, areaId: string): AreaRoleKind | null {
	return p?.areas.find((a) => a.areaId === areaId)?.role ?? null;
}

/** Darf den Bereich sehen und bearbeiten (verantwortlich oder Vertretung). */
export function canWorkInArea(p: Principal | null, areaId: string): boolean {
	return areaRole(p, areaId) !== null;
}

/** Freigeben darf nur die verantwortliche Person, nicht die Vertretung. */
export function canReleaseArea(p: Principal | null, areaId: string): boolean {
	return areaRole(p, areaId) === 'owner';
}

/** Hat überhaupt etwas in fileshift zu tun (sonst keine Sitzung). */
export function hasAnyAccess(appRoles: string[], areaCount: number): boolean {
	return (
		appRoles.includes(APP_ROLE_IT_ADMIN) || appRoles.includes(APP_ROLE_IT_READ) || areaCount > 0
	);
}

/** Nur die bekannten App-Rollen übernehmen. */
export function filterAppRoles(roles: unknown): string[] {
	if (!Array.isArray(roles)) return [];
	const known = new Set([APP_ROLE_IT_ADMIN, APP_ROLE_IT_READ]);
	return [...new Set(roles.filter((r): r is string => typeof r === 'string' && known.has(r)))];
}

/** Startseite je nach Rolle. */
export function homePath(p: Principal): string {
	if (canSeeIt(p)) return '/it';
	if (p.areas.length > 0) return '/bereich';
	return '/kein-zugriff';
}
