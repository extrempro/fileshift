import {
	accountForEntraId,
	allowPersonSearch,
	searchPeopleAsAccounts,
	TOO_MANY_SEARCHES
} from '#lib/server/person-search.ts';
import { error, fail, redirect } from '@sveltejs/kit';
import {
	assignRole,
	deleteArea,
	areaDeleteProblem,
	getArea,
	listAreas,
	removeRole,
	roleOf,
	updateArea,
	validateAreaName,
	type AreaRole
} from '#lib/server/areas.ts';
import { auditLateChange, lateAreas, readLateAnswer } from '#lib/server/late-change.ts';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { listMappings } from '#lib/server/mappings.ts';
import {
	areaForecasts,
	areaLargestFolders,
	moveOfArea,
	phaseFacts,
	setAreaPhase,
	setCutoverDate,
	setDue,
	statusOfArea
} from '#lib/server/move.ts';
import { loadStorage } from '#lib/server/storage.ts';
import {
	MAX_SKIP_REASON,
	isMovePhase,
	parseCutoverForm,
	parseDueForm,
	phaseCheck,
	validateSkipReason
} from '#lib/move.ts';
import { moveLight } from '#lib/storage.ts';
import { isUuid } from '#lib/server/report.ts';
import { moveChecklist, openBeforeDone } from '#lib/server/move-checklist.ts';
import { areaBar } from '#lib/area-bar.ts';

export async function load({ params, locals }) {
	if (!isUuid(params.id)) error(404, 'Bereich nicht gefunden.');
	const area = await getArea(params.id);
	if (!area) error(404, 'Bereich nicht gefunden.');
	const [all, move, forecasts, storage, big, status, checklist] = await Promise.all([
		listMappings(),
		moveOfArea(area.id),
		areaForecasts(),
		loadStorage(),
		areaLargestFolders(),
		statusOfArea(area.id),
		moveChecklist(area.id)
	]);
	const need = forecasts.get(area.id) ?? 0n;
	return {
		area,
		/** Stationen, Status in einem Wort und was als Nächstes zu tun ist */
		status: status!,
		/** Die Leiste über den Reitern */
		bar: areaBar(
			status!,
			{ released: move!.released, phase: move!.phase },
			checklist?.phases ?? null
		),
		mappings: all.filter((m) => m.areaId === area.id),
		/** Umzug: Stand, Termin, Frist und Speicherbedarf */
		move: {
			...move!,
			forecastBytes: need.toString(),
			storage: moveLight(storage.state, Number(need), move!.phase),
			largest: big.get(area.id) ?? []
		},
		isAdmin: isItAdmin(locals.principal)
	};
}

function guard(locals: App.Locals, id: string): string {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (!isUuid(id)) error(404, 'Bereich nicht gefunden.');
	return locals.principal!.accountId;
}

const day = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : null);

export const actions = {
	/** Frist für die Freigabe setzen, verlängern (mit Grund) oder entfernen. */
	frist: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const current = await moveOfArea(params.id);
		if (!current) error(404, 'Bereich nicht gefunden.');
		const parsed = parseDueForm(await request.formData(), current);
		if (!parsed.next) return fail(400, { dueErrors: parsed.errors, dueValues: parsed.values });
		const result = await setDue(params.id, parsed.next);
		if (!result) error(404, 'Bereich nicht gefunden.');
		await audit({
			accountId: actor,
			action: parsed.extended ? 'bereich.frist_verlaengert' : 'bereich.frist',
			objectType: 'area',
			objectId: params.id,
			before: { dueDate: day(result.before.dueDate) },
			after: { dueDate: day(parsed.next.dueDate), note: parsed.next.dueNote }
		});
		return {
			moveMessage: !parsed.next.dueDate
				? 'Die Frist ist entfernt.'
				: parsed.extended
					? 'Die Frist ist verlängert. Der Bereich sieht das neue Datum.'
					: 'Die Frist ist gespeichert.'
		};
	},

	/** Tag des Umzugs eintragen oder entfernen. */
	termin: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const parsed = parseCutoverForm(await request.formData());
		if (parsed.error) return fail(400, { cutoverError: parsed.error, cutoverValue: parsed.value });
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
		return { moveMessage: 'Der Tag des Umzugs ist gespeichert.' };
	},

	/**
	 * Stand des Umzugs setzen: Vorbereitung, Ruhephase, Tag des Umzugs, abgeschlossen. Die Stände
	 * folgen aufeinander; fehlt eine Voraussetzung, geht es nur mit Häkchen und Grund weiter
	 * (steht im Verlauf). Der Schreibschutz vor dem Tag des Umzugs lässt sich nicht überspringen.
	 */
	phase: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const form = await request.formData();
		const phase = form.get('phase');
		if (!isMovePhase(phase)) error(400, 'Ungültige Angabe.');
		const now = await phaseFacts(params.id);
		if (!now) error(404, 'Bereich nicht gefunden.');
		if (phase === 'done' && now.phase !== 'done')
			now.facts.openTasks = await openBeforeDone(params.id);
		const check = phaseCheck(now.phase, phase, now.facts);
		if (check.hard.length > 0) {
			return fail(400, { moveError: check.hard.join(' '), phaseValue: phase });
		}
		const reason = String(form.get('grund') ?? '').trim();
		const skipping = check.skippable.length > 0;
		if (skipping) {
			const back = {
				phaseValue: phase,
				phaseBlockers: check.skippable,
				phaseReason: reason.slice(0, MAX_SKIP_REASON)
			};
			if (form.get('ueberspringen') !== '1') {
				return fail(400, { ...back, moveError: 'Für diesen Stand fehlt noch etwas.' });
			}
			const problem = validateSkipReason(reason);
			if (problem) return fail(400, { ...back, phaseReasonError: problem });
		}
		const result = await setAreaPhase(params.id, phase);
		if (!result) error(404, 'Bereich nicht gefunden.');
		if (result.before !== result.after) {
			await audit({
				accountId: actor,
				action: skipping ? 'bereich.phase_uebersprungen' : 'bereich.phase',
				objectType: 'area',
				objectId: params.id,
				before: { phase: result.before },
				after: skipping
					? { phase: result.after, skipped: check.skippable, reason }
					: { phase: result.after }
			});
		}
		// Wer vom Tag des Umzugs oder von „abgeschlossen“ zurückgeht, bricht den Umzug ab: Der
		// Schreibschutz steht dann noch und muss aufgehoben werden, wenn der Bereich weiterarbeiten soll
		const back =
			(result.before === 'cutover' || result.before === 'done') &&
			(phase === 'preparation' || phase === 'quiet');
		if (back && now.facts.writeLocked) {
			return {
				moveMessage:
					'Der Stand ist gespeichert. Der Schreibschutz der alten Ordner steht noch: Soll der Bereich dort weiterarbeiten, heb ihn auf der Seite „Schreibschutz“ auf.'
			};
		}
		return { moveMessage: 'Der Stand ist gespeichert.' };
	},

	speichern: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		const shared = form.get('shared') === '1';
		const area = await getArea(params.id);
		if (!area) error(404, 'Bereich nicht gefunden.');
		let problem = validateAreaName(name);
		if (
			!problem &&
			(await listAreas()).some(
				(a) => a.id !== area.id && a.name.toLowerCase() === name.toLowerCase()
			)
		) {
			problem = 'Einen Bereich mit diesem Namen gibt es schon.';
		}
		if (!problem && !shared && area.people.filter((p) => p.role === 'owner').length > 1) {
			problem =
				'Der Bereich hat mehrere Verantwortliche. Entferne zuerst alle bis auf eine Person, bevor du „gemeinsam“ abwählst.';
		}
		if (problem) return fail(400, { saveError: problem });
		const result = await updateArea(params.id, name, shared);
		if (!result) error(404, 'Bereich nicht gefunden.');
		await audit({
			accountId: actor,
			action: 'bereich.geaendert',
			objectType: 'area',
			objectId: params.id,
			before: { name: result.before.name, shared: result.before.shared },
			after: { name, shared }
		});
		return { message: 'Der Bereich ist gespeichert.' };
	},

	zuweisen: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const form = await request.formData();
		const role: AreaRole = form.get('role') === 'deputy' ? 'deputy' : 'owner';
		const query = String(form.get('person') ?? '').trim();
		let accountId = form.get('accountId');
		let name = '';
		// In der Echtzeitsuche ausgewählt: Kennung aus Entra
		const picked = form.get('entraId');
		if (!isUuid(accountId) && isUuid(picked)) {
			const account = await accountForEntraId(picked as string);
			if (account) {
				accountId = account.id;
				name = account.displayName;
			}
		}
		if (!isUuid(accountId)) {
			// Ohne Auswahl: suchen. Ein Treffer wird direkt zugewiesen, mehrere stehen zur Wahl.
			if (!allowPersonSearch(actor))
				return fail(429, { assignError: TOO_MANY_SEARCHES, query, role });
			const hits = await searchPeopleAsAccounts(query);
			if (hits.length === 0) {
				return fail(400, {
					assignError:
						query.length < 2
							? 'Bitte gib mindestens zwei Zeichen des Namens ein.'
							: 'Niemand gefunden. Es werden nur aktive Konten aus Entra gefunden; der Abgleich läuft bei jedem Scan.',
					query,
					role
				});
			}
			if (hits.length > 1) return fail(400, { candidates: hits, query, role });
			accountId = hits[0].id;
			name = hits[0].displayName;
		}
		// Ab der Ruhephase: Verantwortliche ändern berührt die Freigabe, nur mit Grund
		const touches = role === 'owner' || (await roleOf(params.id, accountId as string)) === 'owner';
		const late = touches ? await lateAreas([params.id]) : [];
		const answer = readLateAnswer(form);
		if (late.length > 0 && !answer.ok)
			return fail(400, {
				lateRole: {
					action: 'zuweisen' as const,
					accountId: accountId as string,
					role,
					name: name || query,
					areas: late.map((a) => a.name),
					reason: answer.reason,
					error: answer.error
				}
			});
		const result = await assignRole(params.id, accountId as string, role);
		if (result) await auditLateChange(actor, late, answer.reason, 'Verantwortliche geändert');
		if (!result)
			return fail(400, {
				assignError: 'Dieses Konto gibt es nicht oder es ist deaktiviert.',
				query,
				role
			});
		await audit({
			accountId: actor,
			action: 'zustaendigkeit.zugewiesen',
			objectType: 'area',
			objectId: params.id,
			before: result.replaced.length > 0 ? { replacedOwners: result.replaced } : undefined,
			after: { accountId, role }
		});
		return {
			message:
				(name ? `${name} ist jetzt ` : 'Die Person ist jetzt ') +
				(role === 'owner' ? 'verantwortlich.' : 'Vertretung.') +
				(result.replaced.length > 0 ? ' Die bisher verantwortliche Person wurde abgelöst.' : '')
		};
	},

	entfernen: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		const form = await request.formData();
		const accountId = form.get('accountId');
		if (!isUuid(accountId)) error(400, 'Ungültige Person.');
		const current = await roleOf(params.id, accountId);
		const late = current === 'owner' ? await lateAreas([params.id]) : [];
		const answer = readLateAnswer(form);
		if (late.length > 0 && !answer.ok)
			return fail(400, {
				lateRole: {
					action: 'entfernen' as const,
					accountId,
					role: 'owner',
					name: '',
					areas: late.map((a) => a.name),
					reason: answer.reason,
					error: answer.error
				}
			});
		const row = await removeRole(params.id, accountId);
		if (!row) error(404, 'Zuweisung nicht gefunden.');
		await auditLateChange(actor, late, answer.reason, 'Verantwortliche entfernt');
		await audit({
			accountId: actor,
			action: 'zustaendigkeit.entfernt',
			objectType: 'area',
			objectId: params.id,
			before: { accountId, role: row.role }
		});
		return { message: 'Die Zuweisung wurde entfernt.' };
	},

	loeschen: async ({ request, params, locals }) => {
		const actor = guard(locals, params.id);
		if ((await request.formData()).get('sicher') !== '1') {
			return fail(400, { deleteError: 'Bitte bestätige das Löschen mit dem Häkchen.' });
		}
		const problem = await areaDeleteProblem(params.id);
		if (problem) return fail(400, { deleteError: problem });
		const row = await deleteArea(params.id);
		if (!row) error(404, 'Bereich nicht gefunden.');
		await audit({
			accountId: actor,
			action: 'bereich.geloescht',
			objectType: 'area',
			objectId: params.id,
			before: { name: row.name, shared: row.shared }
		});
		redirect(303, '/it');
	}
};
