/** Schritt nach dem Durchlauf: Berechtigungen lesen und Kennungen auflösen (lokales AD und Graph). */
import { readEntraEnv } from '../auth/entra.ts';
import { graphGet } from '../graph.ts';
import { createLdapDirectory, readLdapConfig } from '../ldap.ts';
import { resolvePrincipals } from '../principals.ts';
import { getSetting } from '../settings.ts';
import { aclDepth, collectAcls, createSmbcaclsReader, readSmbCredentials } from './acl.ts';

export async function readPermissions(
	scanId: string,
	touch: () => Promise<void>
): Promise<Record<string, unknown>> {
	const cred = readSmbCredentials();
	if (!cred) return { acl: { skipped: 'Zugangsdaten für die Freigabe fehlen (NAS_READ_USER)' } };
	const depth = aclDepth(await getSetting<unknown>('scan.acl', null));
	const reader = await createSmbcaclsReader(cred);
	let acl;
	try {
		acl = await collectAcls(scanId, reader.read, depth, touch);
	} finally {
		await reader.close();
	}
	if (!readEntraEnv()) return { acl, principals: { skipped: 'Verbindung zu Microsoft fehlt' } };
	// Mit LDAP_URL werden Gruppen über das lokale AD aufgelöst, sonst über Graph
	const ldap = readLdapConfig();
	const directory = ldap ? await createLdapDirectory(ldap) : null;
	try {
		return { acl, principals: await resolvePrincipals(scanId, graphGet, undefined, directory) };
	} finally {
		await directory?.close();
	}
}
