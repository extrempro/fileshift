/**
 * Berechtigungen der Ordner auslesen (docs/spec.md, Abschnitt 5 und 6).
 * Gelesen wird mit smbcacls direkt von der Freigabe, mit dem Lese-Dienstkonto.
 * Gespeichert werden die Rechte der obersten Ebene und aller Ordner bis zur
 * eingestellten Tiefe, die eigene (nicht geerbte) Rechte haben.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq, lte, sql } from 'drizzle-orm';
import { getDb } from '../db/index.ts';
import { folders, sources } from '../db/schema.ts';

export type Right = 'full' | 'change' | 'read' | 'other';

export interface AclEntry {
	sid: string;
	type: 'allow' | 'deny';
	inherited: boolean;
	right: Right;
}

export interface FolderAcl {
	entries: AclEntry[];
	/** Hat der Ordner eigene, nicht geerbte Rechte? */
	explicit: boolean;
	/** Vererbung von oben ist abgeschaltet */
	protected: boolean;
}

const SID = /^S-1-[0-9]+(-[0-9]+)+$/;
export const isSid = (v: string) => SID.test(v);

const FULL_MASK = 0x001f01ff;

function rightFromMask(mask: string): Right {
	const m = mask.trim();
	if (/^0x[0-9a-f]+$/i.test(m)) {
		const n = Number.parseInt(m, 16);
		// 0x40000 WRITE_DAC, 0x2 WRITE_DATA/ADD_FILE, 0x10000 DELETE, 0x1 READ_DATA/LIST
		if ((n & FULL_MASK) === FULL_MASK || n & 0x40000) return 'full';
		if (n & 0x2 || n & 0x10000) return 'change';
		if (n & 0x1) return 'read';
		return 'other';
	}
	const u = m.toUpperCase();
	if (u === 'FULL') return 'full';
	if (u === 'CHANGE') return 'change';
	if (u === 'READ') return 'read';
	// Buchstabenform, z. B. RWXDPO
	if (u.includes('P') || u.includes('O')) return 'full';
	if (u.includes('W') || u.includes('D')) return 'change';
	if (u.includes('R')) return 'read';
	return 'other';
}

/**
 * Liest die Ausgabe von `smbcacls --numeric` (versteht auch die Textform).
 * Zeilen: CONTROL:…, ACL:<SID>:<Typ>/<Flags>/<Maske>
 */
export function parseSmbcacls(output: string): FolderAcl {
	const entries: AclEntry[] = [];
	let isProtected = false;
	for (const raw of output.split('\n')) {
		const line = raw.trim();
		if (line.startsWith('CONTROL:')) {
			const value = line.slice(8).trim();
			isProtected = /^0x[0-9a-f]+$/i.test(value)
				? (Number.parseInt(value, 16) & 0x1000) !== 0
				: value.split('|').includes('PD');
			continue;
		}
		if (!line.startsWith('ACL:')) continue;
		const rest = line.slice(4);
		const cut = rest.lastIndexOf(':');
		if (cut < 0) continue;
		const sid = rest.slice(0, cut).trim();
		const [type = '', flags = '', mask = ''] = rest.slice(cut + 1).split('/');
		if (!isSid(sid)) continue;
		const t = type.trim().toUpperCase();
		const f = flags.trim();
		const inherited = /^(0x[0-9a-f]+|[0-9]+)$/i.test(f)
			? (Number(f) & 0x10) !== 0
			: f.toUpperCase().split('|').includes('I');
		entries.push({
			sid,
			type: t === '1' || t === 'DENIED' ? 'deny' : 'allow',
			inherited,
			right: rightFromMask(mask)
		});
	}
	return {
		entries,
		explicit: isProtected || entries.some((e) => !e.inherited),
		protected: isProtected
	};
}

/** \\server\freigabe\unterordner → { service: //server/freigabe, prefix: unterordner } */
export function uncToService(unc: string): { service: string; prefix: string } | null {
	const parts = unc.replace(/^\\\\/, '').split('\\').filter(Boolean);
	if (parts.length < 2) return null;
	return { service: `//${parts[0]}/${parts[1]}`, prefix: parts.slice(2).join('/') };
}

/** Liest die Berechtigungen eines Ordners; relPath relativ zur Quelle. */
export type AclReader = (uncPath: string, relPath: string) => Promise<FolderAcl>;

export interface SmbCredentials {
	user: string;
	password: string;
	domain: string;
}

export function readSmbCredentials(env: NodeJS.ProcessEnv = process.env): SmbCredentials | null {
	const user = env.NAS_READ_USER?.trim();
	const password = env.NAS_READ_PASSWORD;
	if (!user || !password) return null;
	return { user, password, domain: env.NAS_DOMAIN?.trim() ?? '' };
}

/**
 * Leser auf Basis von smbcacls. Die Zugangsdaten stehen in einer Datei mit
 * Modus 600 im temporären Ordner, nicht in der Befehlszeile. Kein Shell-Aufruf.
 */
export async function createSmbcaclsReader(
	cred: SmbCredentials
): Promise<{ read: AclReader; close: () => Promise<void> }> {
	const dir = await mkdtemp(join(tmpdir(), 'fileshift-smb-'));
	const authFile = join(dir, 'auth');
	await writeFile(
		authFile,
		`username = ${cred.user}\npassword = ${cred.password}\ndomain = ${cred.domain}\n`,
		{ mode: 0o600 }
	);
	const read: AclReader = (uncPath, relPath) =>
		new Promise((resolve, reject) => {
			const target = uncToService(uncPath);
			if (!target) return reject(new Error('Ungültiger UNC-Pfad'));
			// Führender Schrägstrich: Pfad kann nie als Option gelesen werden
			const path = `/${[target.prefix, relPath].filter(Boolean).join('/')}`;
			execFile(
				'smbcacls',
				['--numeric', '-A', authFile, target.service, path],
				{ timeout: 30_000, maxBuffer: 1024 * 1024 },
				(err, stdout) => {
					if (err) return reject(new Error(`smbcacls: ${String(err.message).slice(0, 300)}`));
					resolve(parseSmbcacls(stdout));
				}
			);
		});
	return { read, close: () => rm(dir, { recursive: true, force: true }) };
}

/** Tiefe, bis zu der Berechtigungen gelesen werden (Einstellung „scan.acl“). */
export function aclDepth(setting: unknown): number {
	const d = Number((setting as { depth?: unknown } | null)?.depth);
	return Number.isInteger(d) && d >= 0 && d <= 10 ? d : 3;
}

export interface AclStats {
	folders: number;
	stored: number;
	errors: number;
	message?: string;
}

/**
 * Liest die Berechtigungen aller Ordner des Scans bis zur Tiefe `depth`.
 * Schlägt schon der erste Ordner fehl (z. B. Anmeldung), wird abgebrochen.
 */
export async function collectAcls(
	scanId: string,
	read: AclReader,
	depth: number,
	touch: () => Promise<void> = async () => {},
	onProgress: (done: number, total: number) => Promise<void> = async () => {}
): Promise<AclStats> {
	const db = getDb();
	const rows = await db
		.select({ id: folders.id, path: folders.path, depth: folders.depth, uncPath: sources.uncPath })
		.from(folders)
		.innerJoin(sources, eq(sources.id, folders.sourceId))
		.where(and(eq(folders.scanId, scanId), lte(folders.depth, depth), eq(folders.readable, true)))
		.orderBy(folders.depth, folders.path);
	const stats: AclStats = { folders: rows.length, stored: 0, errors: 0 };
	let next = 0;
	let aborted = false;

	const one = async (row: (typeof rows)[number], first: boolean) => {
		try {
			const acl = await read(row.uncPath, row.path);
			// Oberste Ebene immer; darunter nur Ordner mit eigenen Rechten
			if (row.depth <= 1 || acl.explicit) {
				await db.update(folders).set({ acl }).where(eq(folders.id, row.id));
				stats.stored++;
			}
		} catch (err) {
			stats.errors++;
			const message = err instanceof Error ? err.message : String(err);
			if (first) {
				aborted = true;
				stats.message = message;
			} else {
				await db
					.update(folders)
					.set({ acl: sql`${JSON.stringify({ error: message.slice(0, 300) })}::jsonb` })
					.where(eq(folders.id, row.id));
			}
		}
	};

	if (rows.length > 0) await one(rows[next++], true);
	const worker = async () => {
		while (!aborted && next < rows.length) {
			await one(rows[next++], false);
			await touch();
			await onProgress(next, rows.length);
		}
	};
	await Promise.all([worker(), worker(), worker(), worker()]);
	return stats;
}
