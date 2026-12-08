import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { MAX_ACCEPT_REASON, validateAcceptReason } from '#lib/migration-reports.ts';
import {
	acceptTask,
	withdrawAcceptance,
	importFailures,
	importSummary,
	areaFailures,
	areaReconciliation,
	latestReportCheck
} from '#lib/server/migration-reports.ts';
import { isUuid } from '#lib/server/report.ts';

/** Größte Datei, die hochgeladen werden kann */
const MAX_BYTES = 10 * 1024 * 1024;

export async function load({ params, locals }) {
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	const [view, failures, check] = await Promise.all([
		areaReconciliation(params.id),
		areaFailures(params.id),
		latestReportCheck(params.id)
	]);
	if (!view) error(404, 'Diesen Bereich gibt es nicht.');
	return { view, failures, check, isAdmin: isItAdmin(locals.principal) };
}

/** Liest die hochgeladene Datei als Text; gibt eine Meldung zurück, wenn sie nicht passt. */
async function readUpload(request: Request): Promise<{ text: string } | { problem: string }> {
	const file = (await request.formData()).get('datei');
	if (!(file instanceof File) || file.size === 0) return { problem: 'Bitte wähle eine Datei aus.' };
	if (file.size > MAX_BYTES) {
		return {
			problem: 'Die Datei ist größer als 10 MB. Lade die Berichte je Aufgabe einzeln hoch.'
		};
	}
	if (!/\.csv$/i.test(file.name)) return { problem: 'Erwartet wird eine CSV-Datei.' };
	return { text: await file.text() };
}

export const actions = {
	zusammenfassung: async ({ request, params, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
		const upload = await readUpload(request);
		if ('problem' in upload) return fail(400, { summaryError: upload.problem });
		const result = await importSummary(params.id, upload.text, locals.principal!.accountId);
		if (!result) error(404, 'Diesen Bereich gibt es nicht.');
		if (!result.ok) return fail(400, { summaryError: result.error });
		await audit({
			accountId: locals.principal!.accountId,
			action: 'bereich.bericht_importiert',
			objectType: 'area',
			objectId: params.id,
			after: {
				kind: 'summary',
				matched: result.matched,
				unmatched: result.unmatchedCount,
				checkClean: result.check
					? result.check.missing.length +
							result.check.unknown.length +
							result.check.duplicates.length +
							result.check.wrongTarget.length ===
						0
					: null
			}
		});
		return { summaryResult: result };
	},

	fehler: async ({ request, params, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
		const upload = await readUpload(request);
		if ('problem' in upload) return fail(400, { failureError: upload.problem });
		const result = await importFailures(params.id, upload.text);
		if (!result) error(404, 'Diesen Bereich gibt es nicht.');
		if (!result.ok) return fail(400, { failureError: result.error });
		await audit({
			accountId: locals.principal!.accountId,
			action: 'bereich.bericht_importiert',
			objectType: 'area',
			objectId: params.id,
			after: { kind: 'failures', matched: result.matched, unmatched: result.unmatchedCount }
		});
		return { failureResult: result };
	},

	/** Nicht Umgezogenes einer Aufgabe bewusst hinnehmen (mit Grund, im Verlauf). */
	hinnehmen: async ({ request, params, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
		const form = await request.formData();
		const mappingId = form.get('aufgabe');
		if (!isUuid(mappingId)) error(400, 'Ungültige Aufgabe.');
		const reason = String(form.get('grund') ?? '');
		const back = { acceptFor: mappingId, acceptReason: reason.slice(0, MAX_ACCEPT_REASON) };
		const problem = validateAcceptReason(reason);
		if (problem) return fail(400, { ...back, acceptError: problem });
		const result = await acceptTask(params.id, mappingId, reason, locals.principal!.accountId);
		if (!result) error(404, 'Diesen Bereich gibt es nicht.');
		if ('error' in result) return fail(400, { ...back, acceptError: result.error });
		await audit({
			accountId: locals.principal!.accountId,
			action: 'bereich.fehler_hingenommen',
			objectType: 'mapping',
			objectId: mappingId,
			after: { area: params.id, notMigrated: result.notMigrated, reason: reason.trim() }
		});
		return {
			message: `Hingenommen: ${result.notMigrated} ${result.notMigrated === 1 ? 'Datei' : 'Dateien'} nicht umgezogen.`
		};
	},

	zuruecknehmen: async ({ request, params, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
		const mappingId = (await request.formData()).get('aufgabe');
		if (!isUuid(mappingId)) error(400, 'Ungültige Aufgabe.');
		if (!(await withdrawAcceptance(params.id, mappingId)))
			return fail(400, { error: 'Hier war nichts hingenommen.' });
		await audit({
			accountId: locals.principal!.accountId,
			action: 'bereich.fehler_hinnahme_zurueckgenommen',
			objectType: 'mapping',
			objectId: mappingId,
			after: { area: params.id }
		});
		return { message: 'Zurückgenommen: Die Aufgabe gilt wieder als „mit Fehlern“.' };
	}
};
