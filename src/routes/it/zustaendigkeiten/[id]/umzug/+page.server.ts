import { error, fail } from '@sveltejs/kit';
import { isConfirmKey } from '#lib/move-checklist.ts';
import { isMovePhase, parseCutoverForm, phaseCheck } from '#lib/move.ts';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import {
	confirmTask,
	moveChecklist,
	openBeforeDone,
	withdrawTask
} from '#lib/server/move-checklist.ts';
import { phaseFacts, setAreaPhase, setCutoverDate, statusOfArea } from '#lib/server/move.ts';
import { areaBar } from '#lib/area-bar.ts';
import { isUuid } from '#lib/server/report.ts';

export async function load({ params, locals }) {
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	const [list, status] = await Promise.all([moveChecklist(params.id), statusOfArea(params.id)]);
	if (!list || !status) error(404, 'Diesen Bereich gibt es nicht.');
	return {
		...list,
		status,
		bar: areaBar(status, { released: list.area.released, phase: list.area.phase }, list.phases),
		isAdmin: isItAdmin(locals.principal)
	};
}

function guard(locals: App.Locals, id: string): string {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (!isUuid(id)) error(404, 'Diesen Bereich gibt es nicht.');
	return locals.principal!.accountId;
}

/** Die Aufgabe, so wie sie gerade in der Checkliste steht. */
async function taskOf(id: string, match: (t: { key: string; phase: string | null }) => boolean) {
	const list = await moveChecklist(id);
	if (!list) error(404, 'Diesen Bereich gibt es nicht.');
	return list.phases.flatMap((p) => p.tasks).find(match) ?? null;
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export const actions = {
	/** Eine Aufgabe außerhalb von fileshift bestätigen (Läufe in Migration Manager, Nacharbeit). */
	bestaetigen: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const key = (await request.formData()).get('task');
		if (!isConfirmKey(key)) error(400, 'Unbekannte Aufgabe.');
		const t = await taskOf(params.id, (x) => x.key === key);
		if (!t?.actionable)
			return fail(400, {
				taskError: t?.blocked || 'Diese Aufgabe ist gerade nicht dran.',
				taskFor: key
			});
		await confirmTask(params.id, key, actor);
		await audit({
			accountId: actor,
			action: 'bereich.umzug_bestaetigt',
			objectType: 'area',
			objectId: params.id,
			after: { task: key }
		});
		return { message: `Bestätigt: ${t.title}.` };
	},

	/** Eine Bestätigung zurücknehmen, solange der Umzug noch nicht weiter ist. */
	zuruecknehmen: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const key = (await request.formData()).get('task');
		if (!isConfirmKey(key)) error(400, 'Unbekannte Aufgabe.');
		if (!(await withdrawTask(params.id, key)))
			return fail(400, { taskError: 'Hier war nichts bestätigt.', taskFor: key });
		await audit({
			accountId: actor,
			action: 'bereich.umzug_zurueckgenommen',
			objectType: 'area',
			objectId: params.id,
			after: { task: key }
		});
		return { message: 'Die Bestätigung ist zurückgenommen.' };
	},

	/** Tag des Umzugs eintragen. */
	termin: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const parsed = parseCutoverForm(await request.formData());
		if (parsed.error) return fail(400, { cutoverError: parsed.error, cutoverValue: parsed.value });
		if (!parsed.cutoverDate)
			return fail(400, { cutoverError: 'Wähl einen Tag.', cutoverValue: parsed.value });
		const result = await setCutoverDate(params.id, parsed.cutoverDate);
		if (!result) error(404, 'Bereich nicht gefunden.');
		await audit({
			accountId: actor,
			action: 'bereich.umzugstag',
			objectType: 'area',
			objectId: params.id,
			before: { cutoverDate: day(result.before) },
			after: { cutoverDate: day(result.after) }
		});
		return { message: 'Der Tag des Umzugs ist gespeichert.' };
	},

	/**
	 * Den Stand mit der Checkliste weiterschalten. Geht nur, wenn die Aufgaben davor erledigt sind
	 * und die Regeln für den Stand erfüllt sind; Überspringen gibt es nur über „Stand von Hand“.
	 */
	stand: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const phase = (await request.formData()).get('phase');
		if (!isMovePhase(phase)) error(400, 'Ungültige Angabe.');
		const t = await taskOf(params.id, (x) => x.phase === phase);
		if (!t?.actionable)
			return fail(400, {
				taskError: t?.blocked || 'Dieser Stand ist gerade nicht dran.',
				taskFor: t?.key ?? ''
			});
		const now = await phaseFacts(params.id);
		if (!now) error(404, 'Bereich nicht gefunden.');
		if (phase === 'done' && now.phase !== 'done')
			now.facts.openTasks = await openBeforeDone(params.id);
		const check = phaseCheck(now.phase, phase, now.facts);
		if (check.hard.length > 0)
			return fail(400, { taskError: check.hard.join(' '), taskFor: t.key });
		if (check.skippable.length > 0)
			return fail(400, {
				taskError: `${check.skippable.join(' ')} Soll der Stand trotzdem weiter, geht das mit Grund im Reiter „Bereich“ unter „Stand von Hand ändern“.`,
				taskFor: t.key
			});
		const result = await setAreaPhase(params.id, phase);
		if (!result) error(404, 'Bereich nicht gefunden.');
		await audit({
			accountId: actor,
			action: 'bereich.phase',
			objectType: 'area',
			objectId: params.id,
			before: { phase: result.before },
			after: { phase: result.after, from: 'checkliste' }
		});
		return { message: 'Der Stand ist gespeichert.' };
	}
};
