import { error, fail } from '@sveltejs/kit';
import { isAreaRule } from '#lib/findings.ts';
import {
	areaFindingFolders,
	areaFindingGroups,
	areaHelpRequests,
	areaLongPaths,
	requestHelp
} from '#lib/server/area-view.ts';
import { canWorkInArea } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import { allowRequest, TOO_MANY_REQUESTS, validateRequestText } from '#lib/server/requests.ts';
import { loadScanSettings } from '#lib/server/scan/config.ts';
import { recheckState, requestRecheck } from '#lib/server/scan/recheck.ts';
import { listSources } from '#lib/server/sources.ts';

export async function load({ params }) {
	// Ab wie vielen Zeichen es am PC eng wird, steht in den Einstellungen der Prüfregeln
	const { maxLocalPath } = await loadScanSettings();
	const [findings, folders, help, longPaths, localPaths, recheck, sources] = await Promise.all([
		// Die Einträge selbst kommen gebündelt nach Ordnern (areaFindingFolders)
		areaFindingGroups(params.id, { lean: true }),
		areaFindingFolders(params.id, maxLocalPath),
		areaHelpRequests(params.id),
		areaLongPaths(params.id),
		areaLongPaths(params.id, 'local_path_length', maxLocalPath),
		recheckState(params.id),
		listSources()
	]);
	return {
		findings,
		folders: Object.fromEntries(folders ?? []),
		help,
		// Je Regel zur Länge: die Ordner, deren Kürzen am meisten bringt, und die Grenze
		lengths: { path_length: longPaths, local_path_length: localPaths } as Record<
			string,
			typeof longPaths
		>,
		recheck,
		// Je Laufwerk, wie die Nutzer es im Explorer sehen (für „Pfad kopieren“)
		userPaths: Object.fromEntries(
			sources.filter((s) => s.userPath).map((s) => [s.name, s.userPath!])
		)
	};
}

const RECHECK_ANSWER = {
	queued:
		'Die Prüfung ist angestoßen. Das dauert meist wenige Minuten; die Seite zeigt das Ergebnis von selbst.',
	already: 'Die Prüfung läuft schon.',
	scan: 'Gerade werden alle Laufwerke geprüft. Danach ist auch dein Bereich auf dem neuesten Stand.',
	wait: 'Dein Bereich wurde in der letzten Stunde schon neu geprüft. Versuch es später noch einmal.'
};

export const actions = {
	/** Der Bereich lässt nach dem Aufräumen Namen und Pfadlängen seiner Ordner neu prüfen. */
	pruefen: async ({ params, locals }) => {
		if (!isUuid(params.id) || !canWorkInArea(locals.principal, params.id)) {
			error(403, 'Kein Zugriff auf diesen Bereich.');
		}
		const result = await requestRecheck(params.id, locals.principal!.accountId);
		if (result === 'queued') {
			await audit({
				accountId: locals.principal!.accountId,
				action: 'bereich.nachpruefung_angestossen',
				objectType: 'area',
				objectId: params.id
			});
		}
		return { message: RECHECK_ANSWER[result] };
	},
	hilfe: async ({ request, params, locals }) => {
		if (!isUuid(params.id) || !canWorkInArea(locals.principal, params.id)) {
			error(403, 'Kein Zugriff auf diesen Bereich.');
		}
		const form = await request.formData();
		const rule = String(form.get('rule') ?? '');
		const text = String(form.get('text') ?? '');
		if (!isAreaRule(rule)) error(400, 'Unbekannte Art.');
		const problem = validateRequestText(text);
		if (problem)
			return fail(400, { helpError: problem, helpFor: rule, helpText: text.slice(0, 2000) });
		if (!allowRequest(locals.principal!.accountId)) {
			return fail(429, {
				helpError: TOO_MANY_REQUESTS,
				helpFor: rule,
				helpText: text.slice(0, 2000)
			});
		}
		const row = await requestHelp(params.id, rule, text, locals.principal!.accountId);
		if (!row) error(400, 'Unbekannte Art.');
		await audit({
			accountId: locals.principal!.accountId,
			action: 'bereich.hilfe_erbeten',
			objectType: 'area',
			objectId: params.id,
			after: { requestId: row.id, rule }
		});
		return { message: 'Deine Bitte ist bei der IT angekommen. Die Antwort erscheint hier.' };
	}
};
