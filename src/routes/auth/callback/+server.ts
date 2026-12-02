import { error, redirect } from '@sveltejs/kit';
import * as oidc from 'openid-client';
import { filterAppRoles, hasAnyAccess } from '#lib/server/auth/access.ts';
import {
	ENTRA_SETUP_ERROR,
	getOidcConfiguration,
	identityFromClaims,
	OIDC_COOKIE,
	readEntraEnv,
	safeReturnTo
} from '#lib/server/auth/entra.ts';
import { createSession, loadAreas, SESSION_COOKIE } from '#lib/server/auth/session.ts';
import { upsertAccountFromLogin } from '#lib/server/accounts.ts';
import { audit } from '#lib/server/audit.ts';

interface Pending {
	verifier: string;
	state: string;
	nonce: string;
	returnTo: string;
}

export async function GET({ url, cookies }) {
	const env = readEntraEnv();
	if (!env) error(503, 'Die Anmeldung mit Microsoft ist noch nicht eingerichtet.');
	const raw = cookies.get(OIDC_COOKIE);
	cookies.delete(OIDC_COOKIE, { path: '/' });
	if (!raw) redirect(303, '/anmelden');
	let pending: Pending;
	try {
		pending = JSON.parse(raw) as Pending;
	} catch {
		redirect(303, '/anmelden');
	}

	let config;
	try {
		config = await getOidcConfiguration(env);
	} catch (err) {
		console.error(
			'Anmeldung: Verbindung zu Entra fehlgeschlagen:',
			err instanceof Error ? err.message : err
		);
		error(503, ENTRA_SETUP_ERROR);
	}
	let claims: Record<string, unknown> | undefined;
	try {
		const tokens = await oidc.authorizationCodeGrant(config, url, {
			pkceCodeVerifier: pending.verifier,
			expectedState: pending.state,
			expectedNonce: pending.nonce,
			idTokenExpected: true
		});
		claims = tokens.claims() as Record<string, unknown> | undefined;
	} catch (err) {
		console.error(
			'Anmeldung: Entra hat die Anmeldung abgelehnt:',
			err instanceof Error ? err.message : err
		);
		error(400, 'Die Anmeldung ist fehlgeschlagen. Bitte versuch es noch einmal.');
	}

	let identity;
	try {
		identity = identityFromClaims(claims, env.tenantId);
	} catch (err) {
		const reason = err instanceof Error ? err.message : 'Unbekannter Fehler';
		console.error('Anmeldung: Token nicht verwendbar:', reason);
		error(403, `Die Anmeldung wurde nicht angenommen: ${reason}.`);
	}
	const appRoles = filterAppRoles(identity.roles);
	const account = await upsertAccountFromLogin(identity);
	const areaCount = (await loadAreas(account.id)).length;
	if (!account.enabled || !hasAnyAccess(appRoles, areaCount)) {
		await audit({ accountId: account.id, action: 'anmeldung.kein_zugriff' });
		redirect(303, '/kein-zugriff');
	}

	const session = await createSession(account.id, appRoles);
	cookies.set(SESSION_COOKIE, session.token, {
		path: '/',
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
		expires: session.expiresAt
	});
	await audit({ accountId: account.id, action: 'anmeldung', after: { appRoles } });
	redirect(303, safeReturnTo(pending.returnTo));
}
