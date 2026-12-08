import { error, fail, redirect } from '@sveltejs/kit';
import { areaOptions } from '#lib/server/areas.ts';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import {
	deleteMapping,
	mappingChangeAreas,
	mappingDeleteProblem,
	getMapping,
	parseMappingForm,
	updateMapping
} from '#lib/server/mappings.ts';
import { isUuid } from '#lib/server/report.ts';
import { auditLateChange, lateAreas, readLateAnswer } from '#lib/server/late-change.ts';

export async function load({ params, locals }) {
	if (!isUuid(params.id)) error(404, 'Zeile nicht gefunden.');
	const mapping = await getMapping(params.id);
	if (!mapping) error(404, 'Zeile nicht gefunden.');
	return { mapping, areas: await areaOptions(), isAdmin: isItAdmin(locals.principal) };
}

const pick = (m: Record<string, unknown>) => ({
	targetKind: m.targetKind,
	teamName: m.teamName,
	channelName: m.channelName,
	channelType: m.channelType,
	targetFolder: m.targetFolder,
	areaId: m.areaId
});

export const actions = {
	speichern: async ({ request, params, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		if (!isUuid(params.id)) error(404, 'Zeile nicht gefunden.');
		const form = await request.formData();
		const { input, errors } = await parseMappingForm(form, params.id);
		if (Object.keys(errors).length > 0) return fail(400, { errors, values: input });
		// Ab der Ruhephase hebt ein anderes Ziel die Freigabe auf: nur mit Grund
		const late = await lateAreas(await mappingChangeAreas(params.id, input));
		const answer = readLateAnswer(form);
		if (late.length > 0 && !answer.ok)
			return fail(400, {
				values: input,
				late: { areas: late.map((a) => a.name), reason: answer.reason, error: answer.error }
			});
		const result = await updateMapping(params.id, input);
		if (!result) error(404, 'Zeile nicht gefunden.');
		await auditLateChange(
			locals.principal!.accountId,
			late,
			answer.reason,
			'Ziel einer Zeile geändert'
		);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'mapping.geaendert',
			objectType: 'mapping',
			objectId: params.id,
			before: pick(result.before),
			after: pick(result.after)
		});
		return { message: 'Die Zuordnung ist gespeichert.' };
	},

	loeschen: async ({ request, params, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		if (!isUuid(params.id)) error(404, 'Zeile nicht gefunden.');
		const form = await request.formData();
		if (form.get('sicher') !== '1') {
			return fail(400, { deleteError: 'Bitte bestätige das Löschen mit dem Häkchen.' });
		}
		const problem = await mappingDeleteProblem(params.id);
		if (problem) return fail(400, { deleteError: problem });
		const existing = await getMapping(params.id);
		const late = await lateAreas([existing?.areaId]);
		const answer = readLateAnswer(form);
		if (late.length > 0 && !answer.ok)
			return fail(400, {
				deleteLate: { areas: late.map((a) => a.name), reason: answer.reason, error: answer.error }
			});
		await auditLateChange(locals.principal!.accountId, late, answer.reason, 'Zeile gelöscht');
		const row = await deleteMapping(params.id);
		if (!row) error(404, 'Zeile nicht gefunden.');
		await audit({
			accountId: locals.principal!.accountId,
			action: 'mapping.geloescht',
			objectType: 'mapping',
			objectId: params.id,
			before: { sourceId: row.sourceId, sourcePath: row.sourcePath, ...pick(row) }
		});
		redirect(303, '/it/mapping');
	}
};
