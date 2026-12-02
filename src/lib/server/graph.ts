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

/** Fehler von Graph mit Statuscode, damit Aufrufer z. B. 403 und 404 unterscheiden können. */
export class GraphError extends Error {
	status: number;
	code: string;
	constructor(status: number, code: string, message: string) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

export interface GraphResponse {
	status: number;
	/** Kopfzeilen Location und Content-Location, falls gesetzt */
	location: string | null;
	contentLocation: string | null;
	body: unknown;
}

/** Lesen und Schreiben für die Teams-Anlage. In Tests durch eine Nachbildung ersetzt. */
export interface GraphClient {
	get(path: string): Promise<unknown>;
	post(path: string, body: unknown): Promise<GraphResponse>;
	delete(path: string): Promise<GraphResponse>;
}

async function request(
	method: 'GET' | 'POST' | 'DELETE',
	path: string,
	body?: unknown
): Promise<GraphResponse> {
	if (!path.startsWith('/')) throw new Error('Unerwartete Graph-Adresse');
	for (let attempt = 0; ; attempt++) {
		const res = await fetch(`${GRAPH}${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${await appToken()}`,
				Accept: 'application/json',
				...(body === undefined ? {} : { 'Content-Type': 'application/json' })
			},
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: AbortSignal.timeout(30_000),
			redirect: 'error'
		});
		// Nur bei Drosselung wiederholen: Dann wurde die Anfrage nicht ausgeführt
		if (res.status === 429 && attempt < 3) {
			const wait = Math.min(Number(res.headers.get('Retry-After')) || 2 ** attempt, 30);
			await new Promise((r) => setTimeout(r, wait * 1000));
			continue;
		}
		const text = await res.text();
		let parsed: unknown;
		try {
			parsed = text ? JSON.parse(text) : null;
		} catch {
			parsed = null;
		}
		if (!res.ok) {
			const err = (parsed as { error?: { code?: string; message?: string } } | null)?.error;
			throw new GraphError(
				res.status,
				err?.code ?? '',
				`Graph antwortet mit ${res.status}${err?.message ? `: ${err.message.slice(0, 300)}` : ''}`
			);
		}
		return {
			status: res.status,
			location: res.headers.get('Location'),
			contentLocation: res.headers.get('Content-Location'),
			body: parsed
		};
	}
}

export const graphClient: GraphClient = {
	get: async (path) => (await request('GET', path)).body,
	post: (path, body) => request('POST', path, body),
	delete: (path) => request('DELETE', path)
};

/**
 * Lädt einen Bericht als CSV. Graph antwortet mit einer Weiterleitung auf eine kurzlebige
 * Adresse zum Herunterladen; dorthin geht die Anfrage ohne Anmeldung.
 */
export async function graphReportCsv(path: string): Promise<string> {
	if (!path.startsWith('/reports/')) throw new Error('Unerwartete Graph-Adresse');
	const res = await fetch(`${GRAPH}${path}`, {
		headers: { Authorization: `Bearer ${await appToken()}` },
		signal: AbortSignal.timeout(30_000),
		redirect: 'manual'
	});
	if (res.status !== 302) {
		throw new GraphError(res.status, '', `Graph antwortet mit ${res.status}`);
	}
	const location = res.headers.get('Location') ?? '';
	let url: URL;
	try {
		url = new URL(location);
	} catch {
		throw new Error('Der Bericht ließ sich nicht herunterladen (keine Adresse).');
	}
	if (url.protocol !== 'https:') throw new Error('Der Bericht ließ sich nicht herunterladen.');
	const file = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: 'error' });
	if (!file.ok) throw new Error(`Der Bericht ließ sich nicht herunterladen (${file.status}).`);
	const text = await file.text();
	if (text.length > 2_000_000) throw new Error('Der Bericht ist unerwartet groß.');
	return text;
}
