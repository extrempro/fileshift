import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { isUuid } from '#lib/server/report.ts';
import {
	confirmPrepared,
	finishMove,
	keepScript,
	moveView,
	submitResult,
	type MoveActionResult
} from '#lib/server/share-move.ts';
import { MOVE_MODES, groupPowerShell, type MoveMode } from '#lib/share-move.ts';

export async function load({ params, locals }) {
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	const view = await moveView(params.id);
	if (!view) error(404, 'Diesen Bereich gibt es nicht.');
	const { plan } = view;
	return {
		area: plan.area,
		step: view.step,
		state: view.state,
		kept: view.kept,
		problems: plan.problems,
		unsafe: plan.unsafe,
		count: plan.count,
		rightCount: plan.rightCount,
		areas: plan.areas,
		// Zum Kopieren: so lassen sich die Gruppen im AD anlegen
		powerShell: groupPowerShell(
			plan.areas.flatMap((area) =>
				area.groups.map((g) => ({
					name: g.name,
					description: `fileshift: ${g.right === 'change' ? 'Ändern' : 'Lesen'} in der neuen Ablage, Bereich ${area.name}`,
					members: g.members.map((m) => m.sam)
				}))
			)
		),
		sourcePaths: plan.sourcePaths,
		target:
			plan.settings.volume && plan.settings.share
				? `${plan.settings.volume}/${plan.settings.share}`
				: '',
		isAdmin: isItAdmin(locals.principal)
	};
}

function guard(params: { id: string }, locals: App.Locals): string {
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	return locals.principal!.accountId;
}

async function done(
	result: MoveActionResult | { ok: false; error: string; problems: string[] },
	areaId: string,
	actor: string,
	action: string,
	message: string,
	after: Record<string, unknown> = {}
) {
	if (!result.ok) {
		return fail(400, {
			error: result.error,
			problems: 'problems' in result ? result.problems : []
		});
	}
	await audit({ accountId: actor, action, objectType: 'area', objectId: areaId, after });
	return { message };
}

export const actions = {
	snapshot: async ({ request, params, locals }) => {
		const actor = guard(params, locals);
		const form = await request.formData();
		if (form.get('gruppen') !== '1' || form.get('bestaetigt') !== '1')
			return fail(400, {
				error: 'Bitte bestätige beides: die Gruppen im AD und die Schnappschüsse.',
				problems: []
			});
		return done(
			await confirmPrepared(params.id, actor),
			params.id,
			actor,
			'bereich.ablage_snapshot',
			'Gruppen und Schnappschüsse bestätigt.'
		);
	},

	skript: async ({ params, locals }) => {
		const actor = guard(params, locals);
		return done(
			await keepScript(params.id, actor),
			params.id,
			actor,
			'bereich.ablage_skript',
			'Das Skript ist festgehalten. Lade es jetzt herunter.'
		);
	},

	ergebnis: async ({ request, params, locals }) => {
		const actor = guard(params, locals);
		const form = await request.formData();
		const mode = String(form.get('mode') ?? '');
		if (!(MOVE_MODES as readonly string[]).includes(mode)) error(400, 'Unbekannter Schritt.');
		const text = String(form.get('text') ?? '');
		return done(
			await submitResult(params.id, mode as MoveMode, text, actor),
			params.id,
			actor,
			`bereich.ablage_${mode}`,
			'Das Ergebnis passt. Weiter mit dem nächsten Schritt.',
			{ mode }
		);
	},

	abschluss: async ({ params, locals }) => {
		const actor = guard(params, locals);
		return done(
			await finishMove(params.id, actor),
			params.id,
			actor,
			'bereich.ablage_abgeschlossen',
			'Abgeschlossen.'
		);
	}
};
