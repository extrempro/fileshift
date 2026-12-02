import { isItAdmin } from '#lib/server/auth/access.ts';
import { listMappings, unmappedTopFolders } from '#lib/server/mappings.ts';
import { listSources } from '#lib/server/sources.ts';

export async function load({ locals }) {
	const [mappings, unmapped, sources] = await Promise.all([
		listMappings(),
		unmappedTopFolders(),
		listSources()
	]);
	return {
		mappings,
		unmapped,
		sources: sources.map((s) => ({ id: s.id, name: s.name })),
		isAdmin: isItAdmin(locals.principal)
	};
}
