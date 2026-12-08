import { error, fail } from '@sveltejs/kit';
import { validateLibraryName } from '#lib/migration-csv.ts';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { cleanupArea } from '#lib/server/cleanup.ts';
import { cutoverWait } from '#lib/server/move-checklist.ts';
import { exportChanges, rememberExport, snapshotRowsOf } from '#lib/server/export-diff.ts';
import { saveLibraryName, areaExport } from '#lib/server/export-plan.ts';
import { isUuid } from '#lib/server/report.ts';
import { baselineOf, freshScanProblem, lastDoneScan } from '#lib/server/baseline.ts';

/** So viele Einträge der Nacharbeit zeigt die Seite; alle stehen in der Liste. */
const SHOWN = 25;

export async function load({ params, locals }) {
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	const plan = await areaExport(params.id);
	if (!plan) error(404, 'Diesen Bereich gibt es nicht.');
	const [changes, baseline, scan, cleanWait] = await Promise.all([
		exportChanges(params.id, plan),
		baselineOf(params.id),
		lastDoneScan(),
		plan.leftovers.length > 0 ? cutoverWait(params.id, 'cleanup') : null
	]);
	return {
		changes,
		/** Dateiliste von der ersten Kopie: Grundlage für „seit der ersten Kopie gelöscht“ */
		baseline: baseline
			? { scannedAt: baseline.scannedAt, entries: baseline.entries, createdAt: baseline.createdAt }
			: null,
		staleScan: freshScanProblem(baseline, scan),
		plan: { ...plan, leftovers: plan.leftovers.slice(0, SHOWN) },
		leftoverCount: plan.leftovers.length,
		leftoverFolders: plan.leftovers.filter((l) => l.kind === 'folder').length,
		leftoverConflicts: plan.leftovers.filter((l) => l.conflict).length,
		/** Warum Entfernen noch warten muss (dieselbe Reihenfolge wie in der Checkliste) */
		cleanWait,
		isAdmin: isItAdmin(locals.principal)
	};
}

/** Nacharbeit am Ziel nachsehen oder entfernen; gezeigt wird nur, was Aufmerksamkeit braucht. */
async function cleanup(params: { id: string }, locals: App.Locals, mode: 'check' | 'delete') {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	const result = await cleanupArea(params.id, mode);
	if (!result) error(404, 'Diesen Bereich gibt es nicht.');
	await audit({
		accountId: locals.principal!.accountId,
		action: mode === 'delete' ? 'bereich.nacharbeit_entfernt' : 'bereich.nacharbeit_geprueft',
		objectType: 'area',
		objectId: params.id,
		after: {
			counts: result.counts,
			error: result.error,
			deleted: result.items
				.filter((i) => i.state === 'deleted')
				.map((i) => `${i.site} · ${i.targetPath}`)
		}
	});
	const shown = result.items.filter((i) => i.state !== 'missing' && i.state !== 'later');
	const cleanupResult = {
		mode,
		counts: result.counts,
		error: result.error,
		items: shown.slice(0, SHOWN * 4),
		more: Math.max(0, shown.length - SHOWN * 4)
	};
	return result.ok ? { cleanup: cleanupResult } : fail(400, { cleanup: cleanupResult });
}

export const actions = {
	/**
	 * Weggefallene Zeilen sind in Migration Manager gelöscht: Der Stand von heute gilt als
	 * exportiert. Nur, wenn es nichts Neues herunterzuladen gibt (dafür ist die Zusatzliste da).
	 */
	abgeglichen: async ({ params, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
		const plan = await areaExport(params.id);
		if (!plan) error(404, 'Diesen Bereich gibt es nicht.');
		const changes = await exportChanges(params.id, plan);
		if (!changes?.snapshot || changes.diff.removed.length === 0)
			return fail(400, { diffError: 'Es gibt keine weggefallenen Zeilen.' });
		if (changes.diff.added.length + changes.diff.changed.length > 0)
			return fail(400, { diffError: 'Lade zuerst die Zusatzliste herunter.' });
		await rememberExport(params.id, snapshotRowsOf(plan), 'delta', locals.principal!.accountId);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'bereich.export_abgeglichen',
			objectType: 'area',
			objectId: params.id,
			after: { removed: changes.diff.removed.map((r) => r.source) }
		});
		return { message: 'Vermerkt: Die Aufgaben sind in Migration Manager gelöscht.' };
	},

	nachsehen: ({ params, locals }) => cleanup(params, locals, 'check'),
	entfernen: async ({ params, locals, request }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		if ((await request.formData()).get('sicher') !== '1') {
			return fail(400, { cleanupConfirm: 'Bitte bestätige das Entfernen mit dem Häkchen.' });
		}
		if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
		const wait = await cutoverWait(params.id, 'cleanup');
		if (wait) return fail(400, { cleanupConfirm: wait });
		return cleanup(params, locals, 'delete');
	},

	bibliothek: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const name = String((await request.formData()).get('library') ?? '');
		const problem = validateLibraryName(name);
		if (problem) return fail(400, { libraryError: problem, library: name.slice(0, 120) });
		const change = await saveLibraryName(name, locals.principal!.accountId);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'export.bibliothek_geaendert',
			before: { library: change.before },
			after: { library: change.after }
		});
		return { message: 'Der Name der Bibliothek ist gespeichert.' };
	}
};
