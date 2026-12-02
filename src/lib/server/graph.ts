/**
 * Microsoft Graph mit Anwendungsberechtigungen (Client Credentials mit Zertifikat).
 * Nötig: User.Read.All und GroupMember.Read.All (docs/inbetriebnahme.md).
 */
import * as oidc from 'openid-client';
import { getOidcConfiguration, readEntraEnv } from './auth/entra.ts';

const GRAPH = 'https://graph.microsoft.com/v1.0';

/** Holt eine Seite; url ist ein Pfad ab /v1.0 oder ein vollständiger nextLink. */
export type GraphGet = (url: string) => Promise<{ value?: unknown[]; '@odata.nextLink'?: string }>;

let tokenCache: { token: string; expiresAt: number } | null = null;

async function appToken(): Promise<string> {
	if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.token;
	const env = readEntraEnv();
	if (!env) throw new Error('Die Verbindung zu Microsoft ist nicht eingerichtet');
	const config = await getOidcConfiguration(env);
	const res = await oidc.clientCredentialsGrant(config, {
		scope: 'https://graph.microsoft.com/.default'
	});
	tokenCache = {
		token: res.access_token,
		expiresAt: Date.now() + (res.expires_in ?? 300) * 1000
	};
	return res.access_token;
}

/** Echter Zugriff auf Graph, mit Wiederholung bei Drosselung (429) und 5xx. */
export const graphGet: GraphGet = async (url) => {
	const full = url.startsWith('https://') ? url : `${GRAPH}${url}`;
	if (!full.startsWith(`${GRAPH}/`)) throw new Error('Unerwartete Graph-Adresse');
	for (let attempt = 0; ; attempt++) {
		const res = await fetch(full, {
			headers: {
				Authorization: `Bearer ${await appToken()}`,
				Accept: 'application/json',
				ConsistencyLevel: 'eventual'
			},
			signal: AbortSignal.timeout(30_000),
			redirect: 'error'
		});
		if (res.ok) return (await res.json()) as Awaited<ReturnType<GraphGet>>;
		if ((res.status === 429 || res.status >= 500) && attempt < 3) {
			const wait = Math.min(Number(res.headers.get('Retry-After')) || 2 ** attempt, 60);
			await new Promise((r) => setTimeout(r, wait * 1000));
			continue;
		}
		throw new Error(`Graph antwortet mit ${res.status}`);
	}
};

/** Alle Seiten einer Abfrage einsammeln (höchstens maxPages). */
export async function graphAll<T>(get: GraphGet, url: string, maxPages = 200): Promise<T[]> {
	const out: T[] = [];
	let next: string | undefined = url;
	for (let page = 0; next && page < maxPages; page++) {
		const body: Awaited<ReturnType<GraphGet>> = await get(next);
		out.push(...((body.value ?? []) as T[]));
		next = body['@odata.nextLink'];
	}
	return out;
}
