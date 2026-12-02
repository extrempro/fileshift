import { error, redirect } from '@sveltejs/kit';
import * as oidc from 'openid-client';
import {
	ENTRA_LOGIN_ORIGIN,
	ENTRA_SETUP_ERROR,
	getOidcConfiguration,
	OIDC_COOKIE,
	readEntraEnv,
	safeReturnTo,
	SCOPES
} from '#lib/server/auth/entra.ts';

/** Startet die Anmeldung bei Entra (Authorization Code mit PKCE). */
export async function GET({ url, cookies }) {
	const env = readEntraEnv();
	if (!env) error(503, 'Die Anmeldung mit Microsoft ist noch nicht eingerichtet.');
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
	const verifier = oidc.randomPKCECodeVerifier();
	const state = oidc.randomState();
	const nonce = oidc.randomNonce();
	const returnTo = safeReturnTo(url.searchParams.get('ziel'));
	cookies.set(OIDC_COOKIE, JSON.stringify({ verifier, state, nonce, returnTo }), {
		path: '/',
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
		maxAge: 600
	});
	const target = oidc.buildAuthorizationUrl(config, {
		redirect_uri: new URL('/auth/callback', url.origin).toString(),
		scope: SCOPES,
		code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
		code_challenge_method: 'S256',
		state,
		nonce,
		response_mode: 'query'
	});
	if (!target.toString().startsWith(`${ENTRA_LOGIN_ORIGIN}/`)) error(500, 'Unerwartetes Ziel');
	redirect(303, target.toString(), { external: true });
}
