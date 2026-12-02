import { error, fail } from '@sveltejs/kit';
import { AREA_RULES } from '#lib/findings.ts';
import {
	areaFindingGroups,
	areaHelpRequests,
	areaLongPaths,
	requestHelp
} from '#lib/server/area-view.ts';
import { canWorkInArea } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import { validateRequestText } from '#lib/server/requests.ts';
import { recheckState, requestRecheck } from '#lib/server/scan/recheck.ts';

export async function load({ params }) {
	const [findings, help, longPaths, recheck] = await Promise.all([
		areaFindingGroups(params.id),
		areaHelpRequests(params.id),
		areaLongPaths(params.id),
		recheckState(params.id)
	]);
	return { findings, help, longPaths, recheck };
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
		if (!AREA_RULES[rule]) error(400, 'Unbekannte Art.');
		const problem = validateRequestText(text);
		if (problem)
			return fail(400, { helpError: problem, helpFor: rule, helpText: text.slice(0, 2000) });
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
