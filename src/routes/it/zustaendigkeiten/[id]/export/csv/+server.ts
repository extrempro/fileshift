import { error } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { isForeignNavigation } from '#lib/server/request-guard.ts';
import { audit } from '#lib/server/audit.ts';
import {
	exportCount,
	exportFileName,
	latestSnapshot,
	rememberExport,
	snapshotRowsOf
} from '#lib/server/export-diff.ts';
import { migrationCsv, areaExport } from '#lib/server/export-plan.ts';
import { isUuid } from '#lib/server/report.ts';
import { baselineOf, freshScanProblem, lastDoneScan, takeBaseline } from '#lib/server/baseline.ts';

/** Datei für den Massen-Upload in Migration Manager; gesperrt, solange etwas offen ist. */
export async function GET({ params, locals, url, request }) {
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
	if (!isUuid(params.id)) error(404, 'Diesen Bereich gibt es nicht.');
	const plan = await areaExport(params.id);
	if (!plan) error(404, 'Diesen Bereich gibt es nicht.');
	if (!plan.ready) error(409, 'Der Export ist gesperrt, solange Zeilen nicht bereit sind.');
	// Schon einmal exportiert: Die ganze Liste ein zweites Mal hochgeladen ergibt doppelte Aufgaben
	const before = await latestSnapshot(plan.area.id);
	if (before && url.searchParams.get('nochmal') !== '1') {
		error(
			409,
			`Diese Liste hast du am ${before.createdAt.toLocaleDateString('de-DE')} schon heruntergeladen. Für Änderungen gibt es die Zusatzliste unter „Seit dem letzten Export“; die ganze Liste noch einmal nur mit dem Häkchen auf der Exportseite.`
		);
	}
	// Die erste Liste hält die Dateiliste fest; dafür muss der Scan frisch sein
	const stale = freshScanProblem(await baselineOf(plan.area.id), await lastDoneScan());
	if (stale) error(409, stale);
	const n = (await exportCount(plan.area.id)) + 1;
	await audit({
		accountId: locals.principal!.accountId,
		action: 'bereich.export',
		objectType: 'area',
		objectId: plan.area.id,
		after: { rows: plan.rows.length, library: plan.library, again: !!before }
	});
	// Merken, was in der Datei steht: Am Tag des Umzugs vergleicht fileshift damit
	await rememberExport(plan.area.id, snapshotRowsOf(plan), 'full', locals.principal!.accountId);
	await takeBaseline(plan.area.id);
	return new Response(migrationCsv(plan), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(exportFileName(plan.area.name, n, 'full'))}`,
			'Cache-Control': 'no-store'
		}
	});
}
