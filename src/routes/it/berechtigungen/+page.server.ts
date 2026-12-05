import { pageNumber } from '#lib/server/request-guard.ts';
import { listFolderAcls, unresolvedPrincipals } from '#lib/server/principals.ts';
import { filterOptions, isUuid, scanState } from '#lib/server/report.ts';

interface PermissionStats {
	acl?: { folders?: number; stored?: number; errors?: number; message?: string; skipped?: string };
	principals?: {
		total?: number;
		unknown?: number;
		errors?: number;
		message?: string;
		skipped?: string;
		source?: string;
	};
	permissionsError?: string;
}

export async function load({ url }) {
	const state = await scanState();
	if (!state.latest) return { scan: null };
	const scanId = state.latest.id;
	const source = url.searchParams.get('quelle');
	const filters = {
		sourceId: isUuid(source) ? source : undefined,
		top: url.searchParams.get('ordner')?.slice(0, 255) || undefined,
		onlyExplicit: url.searchParams.get('eigene') === '1'
	};
	const page = pageNumber(url.searchParams.get('seite'));
	const [list, unresolved, options] = await Promise.all([
		listFolderAcls(scanId, filters, page),
		unresolvedPrincipals(scanId),
		filterOptions(scanId)
	]);
	return {
		scan: { startedAt: state.latest.startedAt, stats: state.latest.stats as PermissionStats },
		filters,
		page,
		list,
		unresolved,
		sources: options.sources
	};
}
