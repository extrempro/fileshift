import { error } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { isForeignNavigation } from '#lib/server/request-guard.ts';
import { audit } from '#lib/server/audit.ts';
import { lastExports, rememberExport, snapshotRowsOf } from '#lib/server/export-diff.ts';
import { areaExport, migrationCsvOf, type AreaExport } from '#lib/server/export-plan.ts';
import { isUuid } from '#lib/server/report.ts';
import { baselineOf, freshScanProblem, lastDoneScan, takeBaseline } from '#lib/server/baseline.ts';

const MAX_AREAS = 50;

/** Eine Datei für den Massen-Upload mit den Ordnern mehrerer Bereiche; nur Bereiche, die bereit sind. */
export async function GET({ url, locals, request }) {
	// Der Download hält fest, was exportiert wurde: nur IT-Verwaltung, nur aus der Anwendung heraus
	if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
	if (
		isForeignNavigation(
			request.headers.get('sec-fetch-site'),
			request.headers.get('referer'),
			url.origin
		)
	)
		error(403, 'Bitte lade die Liste über die Export-Seite herunter.');
	const ids = [...new Set(url.searchParams.getAll('bereich'))];
	if (ids.length === 0) error(400, 'Bitte wähle mindestens einen Bereich.');
	if (ids.length > MAX_AREAS || !ids.every(isUuid)) error(400, 'Ungültige Auswahl.');
	const plans: AreaExport[] = [];
	for (const id of ids) {
		const plan = await areaExport(id);
		if (!plan) error(404, 'Einen der Bereiche gibt es nicht.');
		if (!plan.ready)
			error(409, `Der Bereich „${plan.area.name}“ ist noch nicht bereit für den Export.`);
		plans.push(plan);
	}
	const done = await lastExports(plans.map((p) => p.area.id));
	if (done.size > 0 && url.searchParams.get('nochmal') !== '1') {
		const names = plans.filter((p) => done.has(p.area.id)).map((p) => `„${p.area.name}“`);
		error(
			409,
			`Schon exportiert: ${names.join(', ')}. Ein zweites Mal hochgeladen ergibt doppelte Aufgaben. Für Änderungen gibt es je Bereich die Zusatzliste; die ganze Liste noch einmal nur mit dem Häkchen.`
		);
	}
	const scan = await lastDoneScan();
	for (const plan of plans) {
		const stale = freshScanProblem(await baselineOf(plan.area.id), scan);
		if (stale) error(409, `„${plan.area.name}“: ${stale}`);
	}
	await audit({
		accountId: locals.principal!.accountId,
		action: 'export.mehrere_bereiche',
		after: {
			areas: plans.map((p) => p.area.id),
			rows: plans.reduce((n, p) => n + p.rows.length, 0)
		}
	});
	for (const plan of plans) {
		await rememberExport(plan.area.id, snapshotRowsOf(plan), 'full', locals.principal!.accountId);
		await takeBaseline(plan.area.id);
	}
	return new Response(migrationCsvOf(plans), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="migration-manager-${plans.length}-bereiche-${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())}.csv"`,
			'Cache-Control': 'no-store'
		}
	});
}
