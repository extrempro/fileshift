import { error, fail, redirect } from '@sveltejs/kit';
import {
	areaStructure,
	confirmAll,
	confirmMapping,
	requestChange,
	structureProgress,
	unconfirmMapping
} from '#lib/server/area-view.ts';
import { canWorkInArea } from '#lib/server/auth/access.ts';
import { requireOpenArea } from '#lib/server/area-guard.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import { allowRequest, TOO_MANY_REQUESTS, validateRequestText } from '#lib/server/requests.ts';
import { listSources } from '#lib/server/sources.ts';

export async function load({ params, cookies, url }) {
	// Beim ersten Besuch zuerst die Einführung „So läuft der Umzug“
	if (!cookies.get('fileshift-ablauf')) redirect(303, `/bereich/${params.id}/ablauf`);
	const [rows, sources] = await Promise.all([areaStructure(params.id), listSources()]);
	return {
		rows,
		// Je Laufwerk, wie die Nutzer es im Explorer sehen (für „Pfad kopieren“)
		userPaths: Object.fromEntries(
			sources.filter((s) => s.userPath).map((s) => [s.name, s.userPath!])
		),
		progress: structureProgress(rows),
		// Ohne JavaScript stellt die Adresse den Zustand wieder her: Filter, offene Details, offenes Feld
		onlyOpen: url.searchParams.get('nur') === 'offen',
		detailsFor: uuidParam(url, 'details'),
		wishFor: uuidParam(url, 'wunsch')
	};
}

const uuidParam = (url: URL, name: string) => {
	const v = url.searchParams.get(name);
	return isUuid(v) ? v : null;
};

/** Jede Aktion prüft die Zuweisung selbst, zusätzlich zur zentralen Prüfung. */
function guard(locals: App.Locals, areaId: string): string {
	if (!isUuid(areaId) || !canWorkInArea(locals.principal, areaId)) {
		error(403, 'Kein Zugriff auf diesen Bereich.');
	}
	return locals.principal!.accountId;
}

export const actions = {
	passt: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		await requireOpenArea(params.id);
		const mappingId = (await request.formData()).get('mappingId');
		if (!isUuid(mappingId)) error(400, 'Ungültige Zeile.');
		const row = await confirmMapping(params.id, mappingId);
		if (!row)
			return fail(400, {
				error: 'Diese Zeile lässt sich gerade nicht bestätigen. Lade die Seite neu.'
			});
		await audit({
			accountId: actor,
			action: 'struktur.bestaetigt',
			objectType: 'mapping',
			objectId: mappingId
		});
		return { message: `„${row.sourcePath}“ ist bestätigt.` };
	},

	allesPasst: async ({ params, locals }) => {
		const actor = guard(locals, params.id);
		await requireOpenArea(params.id);
		const rows = await confirmAll(params.id);
		for (const r of rows) {
			await audit({
				accountId: actor,
				action: 'struktur.bestaetigt',
				objectType: 'mapping',
				objectId: r.id
			});
		}
		return {
			message:
				rows.length === 0
					? 'Es gab nichts mehr zu bestätigen.'
					: `${rows.length} ${rows.length === 1 ? 'Ordner ist' : 'Ordner sind'} bestätigt.`
		};
	},

	zuruecknehmen: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		await requireOpenArea(params.id);
		const mappingId = (await request.formData()).get('mappingId');
		if (!isUuid(mappingId)) error(400, 'Ungültige Zeile.');
		const row = await unconfirmMapping(params.id, mappingId);
		if (!row) return fail(400, { error: 'Die Bestätigung lässt sich nicht mehr zurücknehmen.' });
		await audit({
			accountId: actor,
			action: 'struktur.bestaetigung_zurueckgenommen',
			objectType: 'mapping',
			objectId: mappingId
		});
		return { message: `Die Bestätigung für „${row.sourcePath}“ ist zurückgenommen.` };
	},

	wunsch: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		await requireOpenArea(params.id);
		const form = await request.formData();
		const mappingId = form.get('mappingId');
		const text = String(form.get('text') ?? '');
		if (!isUuid(mappingId)) error(400, 'Ungültige Zeile.');
		const problem = validateRequestText(text);
		if (problem)
			return fail(400, { wishError: problem, wishFor: mappingId, wishText: text.slice(0, 2000) });
		if (!allowRequest(actor)) {
			return fail(429, {
				wishError: TOO_MANY_REQUESTS,
				wishFor: mappingId,
				wishText: text.slice(0, 2000)
			});
		}
		const row = await requestChange(params.id, mappingId, text, actor);
		if (!row) return fail(400, { error: 'Für diese Zeile kann kein Wunsch mehr gemeldet werden.' });
		await audit({
			accountId: actor,
			action: 'struktur.aenderung_gewuenscht',
			objectType: 'mapping',
			objectId: mappingId,
			after: { requestId: row.id }
		});
		return { message: 'Dein Änderungswunsch ist bei der IT angekommen.', sentFor: mappingId };
	}
};
