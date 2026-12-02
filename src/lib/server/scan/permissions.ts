/** Schritt nach dem Durchlauf: Berechtigungen lesen und Kennungen über Graph auflösen. */
import { readEntraEnv } from '../auth/entra.ts';
import { graphGet } from '../graph.ts';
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
	return { acl, principals: await resolvePrincipals(scanId, graphGet) };
}
