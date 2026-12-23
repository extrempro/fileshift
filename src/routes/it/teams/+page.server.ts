import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { activateMembers, activationWait } from '#lib/server/activate.ts';
import { MAX_SKIP_REASON, validateSkipReason } from '#lib/move.ts';
import { audit } from '#lib/server/audit.ts';

import { loadPlan, savePattern } from '#lib/server/provision-plan.ts';
import {
	adoptTeam,
	advanceArchive,
	advanceTeam,
	releaseAdoption,
	setFolderUrl
} from '#lib/server/provision.ts';

import { isUuid } from '#lib/server/report.ts';
import { validatePattern } from '#lib/naming.ts';

export async function load({ locals, url }) {
	const check = url.searchParams.get('pruefen') === '1';
	const plan = await loadPlan({ areaId: null, check });
	if (check) {
		await audit({
			accountId: locals.principal!.accountId,
			action: 'teams.plan_geprueft',
			after: { teams: plan.teams.length, ok: plan.checked }
		});
	}
	// Am Umzugstag: Warten die Mitglieder noch auf die Nacharbeit am Ziel?
	const teams = await Promise.all(
		plan.teams.map(async (t) => ({
			...t,
			activation: {
				...t.activation,
				waiting:
					t.activation.allowed && t.activation.done < t.activation.total
						? await activationWait(t.areaIds)
						: null
			}
		}))
	);
	return { plan: { ...plan, teams }, isAdmin: isItAdmin(locals.principal) };
}

export const actions = {
	anlegen: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const name = String(form.get('name') ?? '').slice(0, 200);
		if (!name) error(400, 'Ungültiges Team.');
		// Das erste Anlegen braucht eine ausdrückliche Bestätigung; Fortsetzen nicht
		if (form.get('neu') === '1' && form.get('sicher') !== '1') {
			return fail(400, { team: name, teamError: 'Bitte bestätige das Anlegen mit dem Häkchen.' });
		}
		const archive = form.get('art') === 'archive';
		const result = archive
			? await advanceArchive(name, locals.principal!.accountId)
			: await advanceTeam(name, locals.principal!.accountId);
		await audit({
			accountId: locals.principal!.accountId,
			action: result.ok ? 'teams.angelegt_schritt' : 'teams.anlegen_fehlgeschlagen',
			objectType: archive ? 'archive' : 'team',
			objectId: name,
			after: { status: result.status, steps: result.steps, error: result.error }
		});
		if (!result.ok)
			return fail(400, { team: name, teamError: result.error, teamSteps: result.steps });
		return { team: name, teamSteps: result.steps };
	},

	/** Ein Team, das es in Microsoft 365 schon gibt, übernehmen (nur lesend, nichts wird angelegt). */
	uebernehmen: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const name = String(form.get('name') ?? '').slice(0, 200);
		if (!name) error(400, 'Ungültiges Team.');
		if (form.get('sicher') !== '1') {
			return fail(400, {
				team: name,
				teamError: 'Bitte bestätige das Übernehmen mit dem Häkchen.'
			});
		}
		const result = await adoptTeam(name, locals.principal!.accountId);
		await audit({
			accountId: locals.principal!.accountId,
			action: result.ok ? 'teams.uebernommen' : 'teams.uebernehmen_fehlgeschlagen',
			objectType: 'team',
			objectId: name,
			after: { steps: result.steps, error: result.error }
		});
		if (!result.ok)
			return fail(400, { team: name, teamError: result.error, teamSteps: result.steps });
		return { team: name, teamSteps: result.steps };
	},

	/** Übernahme zurücknehmen, solange der Umzug der Bereiche nicht begonnen hat. */
	uebernahmeZurueck: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const name = String(form.get('name') ?? '').slice(0, 200);
		if (!name) error(400, 'Ungültiges Team.');
		if (form.get('sicher') !== '1') {
			return fail(400, {
				team: name,
				teamError: 'Bitte bestätige das Zurücknehmen mit dem Häkchen.'
			});
		}
		const result = await releaseAdoption(name);
		if (!result.ok) return fail(400, { team: name, teamError: result.error });
		await audit({
			accountId: locals.principal!.accountId,
			action: 'teams.uebernahme_zurueckgenommen',
			objectType: 'team',
			objectId: name
		});
		return {
			team: name,
			teamSteps: ['Die Übernahme ist zurückgenommen. In Microsoft 365 wurde nichts geändert.']
		};
	},

	/** Am Stichtag: Mitglieder in Team, Kanäle oder Archiv eintragen. */
	freischalten: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const name = String(form.get('name') ?? '').slice(0, 200);
		if (!name) error(400, 'Ungültiges Team.');
		const kind = form.get('art') === 'archive' ? 'archive' : 'team';
		if (form.get('sicher') !== '1') {
			return fail(400, {
				team: name,
				teamError: 'Bitte bestätige das Freischalten mit dem Häkchen.'
			});
		}
		const skipOrder = form.get('ueberspringen') === '1';
		const reason = String(form.get('grund') ?? '').trim();
		if (skipOrder) {
			const problem = validateSkipReason(reason)?.replace(
				'warum du den Stand trotzdem setzt',
				'warum du trotzdem freischaltest'
			);
			if (problem)
				return fail(400, {
					team: name,
					teamError: problem,
					reasonError: problem,
					reason: reason.slice(0, MAX_SKIP_REASON)
				});
		}
		const result = await activateMembers(name, kind, undefined, { skipOrder });
		if (result.waiting) return fail(400, { team: name, teamError: result.waiting });
		await audit({
			accountId: locals.principal!.accountId,
			action: result.ok ? 'teams.mitglieder_freigeschaltet' : 'teams.freischalten_fehlgeschlagen',
			objectType: kind,
			objectId: name,
			after: {
				added: result.added,
				already: result.already,
				skipped: result.skipped,
				total: result.total,
				error: result.error,
				...(skipOrder ? { orderSkipped: true, reason } : {})
			}
		});
		const steps = [
			`${result.added} neu eingetragen, ${result.already} waren schon eingetragen.`,
			...(result.skipped > 0 ? [`${result.skipped} deaktivierte Konten wurden ausgelassen.`] : [])
		];
		if (!result.ok) return fail(400, { team: name, teamError: result.error, teamSteps: steps });
		return { team: name, teamSteps: steps };
	},

	adresse: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const id = form.get('channel');
		const url = String(form.get('url') ?? '').slice(0, 900);
		const team = String(form.get('team') ?? '').slice(0, 200);
		if (!isUuid(id)) error(400, 'Ungültiger Kanal.');
		const result = await setFolderUrl(id, url);
		if (result === 'unknown') error(404, 'Kanal nicht gefunden.');
		if (result === 'invalid') {
			return fail(400, {
				team,
				teamError:
					'Das ist keine Adresse eines Ordners in SharePoint. Sie beginnt mit https:// und enthält „.sharepoint.com/“.'
			});
		}
		await audit({
			accountId: locals.principal!.accountId,
			action: 'teams.adresse_eingetragen',
			objectType: 'team',
			objectId: result.team,
			after: { channel: result.channel, url: url.trim() || null }
		});
		return {
			team: result.team,
			teamSteps: [`Die Adresse für „${result.channel}“ ist gespeichert.`]
		};
	},

	muster: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const pattern = String((await request.formData()).get('pattern') ?? '').slice(0, 200);
		const problem = validatePattern(pattern);
		if (problem) return fail(400, { patternError: problem, pattern });
		const result = await savePattern(pattern, locals.principal!.accountId);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'teams.namensmuster',
			objectType: 'setting',
			objectId: 'teams.naming',
			before: { pattern: result.before },
			after: { pattern: result.after }
		});
		return {
			message:
				'Das Namensmuster ist gespeichert. Es gilt für neue Vorschläge und für die Prüfung hier.'
		};
	}
};
