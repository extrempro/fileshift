/**
 * Lesender Zugriff auf das lokale Active Directory per LDAPS (docs/spec.md, Abschnitt 5).
 * Damit werden Gruppen aus den Ordnerrechten aufgelöst, die nicht nach Entra
 * synchronisiert sind. Abgefragt wird mit `ldapsearch` (ohne Shell); das Kennwort
 * steht in einer Datei mit Modus 600, nicht in der Befehlszeile.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface DirectoryEntry {
	dn: string;
	name: string;
	isGroup: boolean;
}

export interface DirectoryMember {
	sid: string;
	name: string;
}

/** Was fileshift vom Verzeichnis braucht; in Tests nachgestellt. */
export interface Directory {
	findBySid(sid: string): Promise<DirectoryEntry | null>;
	/** Alle Personen in der Gruppe, auch über verschachtelte Gruppen. */
	groupMembers(groupDn: string): Promise<DirectoryMember[]>;
	close(): Promise<void>;
}

export interface LdapConfig {
	url: string;
	bindUser: string;
	bindPassword: string;
	caFile: string | null;
	baseDn: string | null;
}

/** Liest die Konfiguration; null, wenn LDAP nicht eingerichtet ist. Nur LDAPS. */
export function readLdapConfig(env: NodeJS.ProcessEnv = process.env): LdapConfig | null {
	const url = env.LDAP_URL?.trim() ?? '';
	if (!/^ldaps:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url)) return null;
	const domain = env.NAS_DOMAIN?.trim();
	const nasUser = env.NAS_READ_USER?.trim();
	const bindUser =
		env.LDAP_BIND_USER?.trim() || (nasUser ? (domain ? `${domain}\\${nasUser}` : nasUser) : '');
	const bindPassword = env.LDAP_BIND_PASSWORD || env.NAS_READ_PASSWORD || '';
	if (!bindUser || !bindPassword) return null;
	return {
		url,
		bindUser,
		bindPassword,
		caFile: env.LDAP_CA_FILE?.trim() || null,
		baseDn: env.LDAP_BASE_DN?.trim() || null
	};
}

/** Zeichen maskieren, die in einem LDAP-Filter eine Bedeutung haben (RFC 4515). */
export function escapeFilter(value: string): string {
	return value.replace(/[\\*()\0]/g, (c) => `\\${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
}

/** Binäre SID (objectSid) in die Schreibweise S-1-5-21-… umwandeln. */
export function sidFromBuffer(buf: Buffer): string | null {
	if (buf.length < 8 || buf.length !== 8 + buf[1] * 4) return null;
	const authority = buf.readUIntBE(2, 6);
	let sid = `S-${buf[0]}-${authority}`;
	for (let i = 0; i < buf[1]; i++) sid += `-${buf.readUInt32LE(8 + i * 4)}`;
	return sid;
}

export type LdifEntry = Map<string, (string | Buffer)[]>;

/**
 * Liest LDIF, wie es `ldapsearch -LLL -o ldif-wrap=no` ausgibt. Werte mit „::“
 * sind Base64 und bleiben Buffer (objectSid) – außer beim dn, der Text ist.
 */
export function parseLdif(text: string): LdifEntry[] {
	const entries: LdifEntry[] = [];
	let current: LdifEntry | null = null;
	for (const line of text.split(/\r?\n/)) {
		if (line === '') {
			current = null;
			continue;
		}
		if (line.startsWith('#') || line.startsWith(' ')) continue;
		const m = /^([A-Za-z0-9;.-]+)(::?) ?(.*)$/.exec(line);
		if (!m) continue;
		const key = m[1].toLowerCase();
		if (key === 'search' || key === 'result' || key === 'ref') continue;
		const base64 = m[2] === '::';
		const raw = base64 ? Buffer.from(m[3], 'base64') : m[3];
		const value = base64 && key !== 'objectsid' ? raw.toString('utf8') : raw;
		if (key === 'dn') {
			current = new Map([['dn', [value]]]);
			entries.push(current);
		} else if (current) {
			const list = current.get(key) ?? [];
			list.push(value);
			current.set(key, list);
		}
	}
	return entries;
}

const text = (e: LdifEntry, key: string): string | null => {
	const v = e.get(key)?.[0];
	return typeof v === 'string' ? v : null;
};

const SID = /^S-1-[0-9]+(-[0-9]+)+$/;

/** Verzeichnis auf Basis von ldapsearch. */
export async function createLdapDirectory(config: LdapConfig): Promise<Directory> {
	const dir = await mkdtemp(join(tmpdir(), 'fileshift-ldap-'));
	const passwordFile = join(dir, 'pw');
	// Ohne Zeilenende: ldapsearch -y liest die Datei vollständig als Kennwort
	await writeFile(passwordFile, config.bindPassword, { mode: 0o600 });

	const search = (base: string, scope: 'base' | 'sub', filter: string, attrs: string[]) =>
		new Promise<LdifEntry[]>((resolve, reject) => {
			const args = [
				'-LLL',
				'-x',
				'-o',
				'ldif-wrap=no',
				'-o',
				'nettimeout=10',
				'-H',
				config.url,
				'-D',
				config.bindUser,
				'-y',
				passwordFile,
				'-E',
				'pr=1000/noprompt',
				'-b',
				base,
				'-s',
				scope,
				filter,
				...attrs
			];
			execFile(
				'ldapsearch',
				args,
				{
					timeout: 60_000,
					maxBuffer: 64 * 1024 * 1024,
					env: {
						PATH: process.env.PATH,
						LDAPTLS_REQCERT: 'demand',
						...(config.caFile ? { LDAPTLS_CACERT: config.caFile } : {})
					}
				},
				(err, stdout, stderr) => {
					if (err) {
						const reason = String(stderr || err.message)
							.trim()
							.split('\n')[0]
							.slice(0, 300);
						return reject(new Error(`LDAP: ${reason}`));
					}
					resolve(parseLdif(stdout));
				}
			);
		});

	let baseDn = config.baseDn;
	const base = async () => {
		if (!baseDn) {
			const [root] = await search('', 'base', '(objectClass=*)', ['defaultNamingContext']);
			baseDn = root ? text(root, 'defaultnamingcontext') : null;
			if (!baseDn) throw new Error('LDAP: Basis des Verzeichnisses nicht gefunden');
		}
		return baseDn;
	};

	return {
		async findBySid(sid) {
			if (!SID.test(sid)) return null;
			const [entry] = await search(await base(), 'sub', `(objectSid=${sid})`, [
				'cn',
				'displayName',
				'sAMAccountName',
				'objectClass'
			]);
			if (!entry) return null;
			const classes = (entry.get('objectclass') ?? []).map((c) => String(c).toLowerCase());
			return {
				dn: text(entry, 'dn') ?? '',
				name:
					text(entry, 'displayname') ?? text(entry, 'cn') ?? text(entry, 'samaccountname') ?? sid,
				isGroup: classes.includes('group')
			};
		},
		async groupMembers(groupDn) {
			// 1.2.840.113556.1.4.1941: Mitgliedschaft auch über verschachtelte Gruppen
			const filter = `(&(objectCategory=person)(objectClass=user)(memberOf:1.2.840.113556.1.4.1941:=${escapeFilter(groupDn)}))`;
			const entries = await search(await base(), 'sub', filter, ['objectSid', 'displayName', 'cn']);
			const out: DirectoryMember[] = [];
			for (const e of entries) {
				const raw = e.get('objectsid')?.[0];
				const sid = Buffer.isBuffer(raw) ? sidFromBuffer(raw) : null;
				if (sid) out.push({ sid, name: text(e, 'displayname') ?? text(e, 'cn') ?? sid });
			}
			return out;
		},
		close: () => rm(dir, { recursive: true, force: true })
	};
}
