import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import {
	assignAreaToWave,
	createWave,
	deleteWave,
	listWaves,
	setWavePhase,
	updateWave
} from '#lib/server/waves.ts';
import { WAVE_PHASES, parseWaveForm, type WavePhase } from '#lib/waves.ts';

export async function load({ locals }) {
	return { ...(await listWaves()), isAdmin: isItAdmin(locals.principal) };
}

function admin(locals: App.Locals): string {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	return locals.principal!.accountId;
}

const dates = (w: { name: string; cutoverDate: Date | null; dueDate: Date | null }) => ({
	name: w.name,
	cutoverDate: w.cutoverDate,
	dueDate: w.dueDate
});

export const actions = {
	anlegen: async ({ request, locals }) => {
		const actor = admin(locals);
		const { input, errors, values } = parseWaveForm(await request.formData());
		if (Object.keys(errors).length > 0)
			return fail(400, { createErrors: errors, createValues: values });
		const row = await createWave(input);
		await audit({
			accountId: actor,
			action: 'welle.angelegt',
			objectType: 'wave',
			objectId: row.id,
			after: dates(input)
		});
		return { message: `Die Welle „${input.name}“ ist angelegt.` };
	},

	speichern: async ({ request, locals }) => {
		const actor = admin(locals);
		const form = await request.formData();
		const id = form.get('id');
		if (!isUuid(id)) error(400, 'Ungültige Welle.');
		const { input, errors, values } = parseWaveForm(form);
		if (Object.keys(errors).length > 0)
			return fail(400, { editFor: id, editErrors: errors, editValues: values });
		const result = await updateWave(id, input);
		if (!result) error(404, 'Welle nicht gefunden.');
		await audit({
			accountId: actor,
			action: 'welle.geaendert',
			objectType: 'wave',
			objectId: id,
			before: dates(result.before),
			after: dates(input)
		});
		return { message: `Die Welle „${input.name}“ ist gespeichert.` };
	},

	phase: async ({ request, locals }) => {
		const actor = admin(locals);
		const form = await request.formData();
		const id = form.get('id');
		const phase = String(form.get('phase') ?? '') as WavePhase;
		if (!isUuid(id) || !WAVE_PHASES.includes(phase)) error(400, 'Ungültige Angabe.');
		const result = await setWavePhase(id, phase);
		if (!result) error(404, 'Welle nicht gefunden.');
		if (result.before !== result.after) {
			await audit({
				accountId: actor,
				action: 'welle.phase',
				objectType: 'wave',
				objectId: id,
				before: { phase: result.before },
				after: { phase: result.after }
			});
		}
		return { message: 'Die Phase ist gespeichert.' };
	},

	loeschen: async ({ request, locals }) => {
		const actor = admin(locals);
		const form = await request.formData();
		const id = form.get('id');
		if (!isUuid(id)) error(400, 'Ungültige Welle.');
		if (form.get('sicher') !== '1') {
			return fail(400, {
				deleteFor: id,
				deleteError: 'Bitte bestätige das Löschen mit dem Häkchen.'
			});
		}
		const row = await deleteWave(id);
		if (!row) error(404, 'Welle nicht gefunden.');
		await audit({
			accountId: actor,
			action: 'welle.geloescht',
			objectType: 'wave',
			objectId: id,
			before: dates(row)
		});
		return {
			message: `Die Welle „${row.name}“ ist gelöscht. Ihre Bereiche stehen wieder ohne Welle da.`
		};
	},

	zuordnen: async ({ request, locals }) => {
		const actor = admin(locals);
		const form = await request.formData();
		const areaId = form.get('areaId');
		const waveRaw = form.get('waveId');
		const waveId = waveRaw === '' || waveRaw === null ? null : waveRaw;
		if (!isUuid(areaId) || (waveId !== null && !isUuid(waveId))) error(400, 'Ungültige Angabe.');
		const result = await assignAreaToWave(areaId, waveId as string | null);
		if (!result) error(404, 'Bereich oder Welle nicht gefunden.');
		if (result.before !== result.after) {
			await audit({
				accountId: actor,
				action: 'welle.bereich_zugeordnet',
				objectType: 'area',
				objectId: areaId,
				before: { waveId: result.before },
				after: { waveId: result.after }
			});
		}
		return {
			message: waveId
				? 'Der Bereich ist der Welle zugeordnet.'
				: 'Der Bereich ist aus der Welle genommen.'
		};
	}
};
