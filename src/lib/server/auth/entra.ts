/**
 * Anmeldung über Microsoft Entra ID per OpenID Connect (docs/spec.md, Abschnitt 3).
 *
 * Die App-Registrierung meldet sich mit einem Zertifikat an (private_key_jwt),
 * nicht mit einem Client-Secret. Konfiguration nur über Umgebungsvariablen:
 * ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CERT_FILE (Zertifikat, PEM) und
 * ENTRA_KEY_FILE (privater Schlüssel, PEM, PKCS#8).
 */
import { createHash, X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { importPKCS8 } from 'jose';
import * as oidc from 'openid-client';

export const OIDC_COOKIE = '__Host-fileshift-oidc';
export const ENTRA_LOGIN_ORIGIN = 'https://login.microsoftonline.com';
export const SCOPES = 'openid profile email';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface EntraEnv {
	tenantId: string;
	clientId: string;
	certFile: string;
	keyFile: string;
}

/** Liest die Konfiguration; null, wenn etwas fehlt oder ungültig ist. */
export function readEntraEnv(env: NodeJS.ProcessEnv = process.env): EntraEnv | null {
	const tenantId = env.ENTRA_TENANT_ID?.trim() ?? '';
	const clientId = env.ENTRA_CLIENT_ID?.trim() ?? '';
	const certFile = env.ENTRA_CERT_FILE?.trim() ?? '';
	const keyFile = env.ENTRA_KEY_FILE?.trim() ?? '';
	if (!GUID.test(tenantId) || !GUID.test(clientId) || !certFile || !keyFile) return null;
	// Platzhalter aus .env.example (lauter Nullen) zählen als „nicht eingerichtet“
	if (/^[0-]+$/.test(tenantId) || /^[0-]+$/.test(clientId)) return null;
	return { tenantId, clientId, certFile, keyFile };
}

/** Fingerabdrücke des Zertifikats für den Kopf der Client-Assertion. */
export function certThumbprints(pem: string): { x5t: string; x5tS256: string } {
	const der = new X509Certificate(pem).raw;
	return {
		x5t: createHash('sha1').update(der).digest('base64url'),
		x5tS256: createHash('sha256').update(der).digest('base64url')
	};
}

/** Verständliche Meldung, wenn die Verbindung zu Entra nicht zustande kommt. */
export const ENTRA_SETUP_ERROR =
	'Die Verbindung zu Microsoft konnte nicht aufgebaut werden. Bitte prüfe in der Konfiguration die Tenant-ID, die Client-ID sowie Zertifikat und Schlüssel. Einzelheiten stehen im Protokoll der Anwendung.';

let cached: { key: string; config: oidc.Configuration } | null = null;

export async function getOidcConfiguration(env: EntraEnv): Promise<oidc.Configuration> {
	const key = `${env.tenantId}|${env.clientId}|${env.certFile}`;
	if (cached?.key === key) return cached.config;
	const [certPem, keyPem] = await Promise.all([
		readFile(env.certFile, 'utf8'),
		readFile(env.keyFile, 'utf8')
	]);
	const { x5t, x5tS256 } = certThumbprints(certPem);
	const privateKey = await importPKCS8(keyPem, 'RS256');
	const config = await oidc.discovery(
		new URL(`${ENTRA_LOGIN_ORIGIN}/${env.tenantId}/v2.0`),
		env.clientId,
		undefined,
		oidc.PrivateKeyJwt(privateKey, {
			[oidc.modifyAssertion]: (header) => {
				header.x5t = x5t;
				header['x5t#S256'] = x5tS256;
			}
		}),
		{ timeout: 10 }
	);
	cached = { key, config };
	return config;
}

/** Was nach der Anmeldung aus dem ID-Token gebraucht wird. */
export interface EntraIdentity {
	entraId: string;
	tenantId: string;
	displayName: string;
	userPrincipalName: string;
	roles: unknown;
}

/** Prüft die Claims des ID-Tokens auf das Nötigste. */
export function identityFromClaims(
	claims: Record<string, unknown> | undefined,
	expectedTenant: string
): EntraIdentity {
	if (!claims) throw new Error('Kein ID-Token erhalten');
	const oid = String(claims.oid ?? '');
	const tid = String(claims.tid ?? '');
	if (!GUID.test(oid)) throw new Error('Objekt-ID fehlt im Token');
	if (tid.toLowerCase() !== expectedTenant.toLowerCase()) throw new Error('Falscher Tenant');
	const upn = String(claims.preferred_username ?? claims.email ?? '').slice(0, 320);
	const name = String(claims.name ?? upn).slice(0, 200);
	return {
		entraId: oid,
		tenantId: tid,
		displayName: name,
		userPrincipalName: upn,
		roles: claims.roles
	};
}

/** Nur relative Ziele innerhalb von fileshift zulassen (kein Open Redirect). */
export function safeReturnTo(value: string | null | undefined): string {
	if (!value || value.length > 1000) return '/';
	if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
	// Nur druckbares ASCII: Anderes kann nicht in der Kopfzeile „Location“ stehen (Adressen der
	// Anwendung sind ohnehin kodiert), Steuerzeichen und Leerzeichen entfernt der Browser zum Teil.
	for (let i = 0; i < value.length; i++) {
		const c = value.charCodeAt(i);
		if (c <= 0x20 || c >= 0x7f) return '/';
	}
	return value;
}
