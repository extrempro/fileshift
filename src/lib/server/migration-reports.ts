/**
 * Berichte von Migration Manager importieren und mit dem Plan abgleichen
 * (docs/spec.md, Abschnitte 9 und 12). Die Dateien lädt die IT hoch; gespeichert werden
 * nur Zahlen je Aufgabe und die Fehler einzelner Dateien.
 */
import { and, desc, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import {
	parseFailureReport,
	parseSummaryReport,
	sourceKey,
	taskVerdict,
	type FailureKind,
	type TaskVerdict
} from '../migration-reports.ts';
import { getDb } from './db/index.ts';
import { uncJoin } from '../migration-csv.ts';
import {
	checkReport,
	parseReportCheck,
	reportCheckClean,
	type ReportCheck
} from '../report-check.ts';
import {
	folders,
	mappings,
	migrationReports,
	migrationTasks,
	reportChecks,
	sources
} from './db/schema.ts';
import { areaExport } from './export-plan.ts';
import { latestScanId } from './mappings.ts';

/** Höchstens so viele Fehlerzeilen je Import */
export const MAX_FAILURES = 50_000;

export type ImportResult =
	| { ok: false; error: string }
	| {
			ok: true;
			/** Zeilen, die zu einem Ordner dieses Bereichs gehören */
			matched: number;
			/** Quellen aus der Datei, die zu keinem Ordner dieses Bereichs gehören (höchstens 10) */
			unmatched: string[];
			unmatchedCount: number;
			/** Gegenprobe: passt der Bericht zur erwarteten Liste? (nur bei der Zusammenfassung) */
			check?: ReportCheck;
	  };

/** Zeilen des Bereichs mit dem Quellpfad, wie er in der Datei für Migration Manager stand. */
async function areaRows(areaId: string) {
	const plan = await areaExport(areaId);
	if (!plan) return null;
	return plan.rows.map((r) => ({ ...r, key: sourceKey(r.source) }));
}

/** Importiert „Aggregate Summary Report.csv“ und setzt den Stand der Mapping-Zeilen. */
export async function importSummary(
	areaId: string,
	csv: string,
	actor: string
): Promise<ImportResult | null> {
	const rows = await areaRows(areaId);
	if (!rows) return null;
	const parsed = parseSummaryReport(csv);
	if (!parsed.ok) return parsed;
	const db = getDb();
	const byKey = new Map(rows.map((r) => [r.key, r]));
	const unmatched: string[] = [];
	let matched = 0;
	for (const t of parsed.rows) {
		const row = byKey.get(sourceKey(t.source));
		if (!row) {
			unmatched.push(t.source);
			continue;
		}
		matched++;
		const values = {
			status: t.status.slice(0, 40),
			toMigrate: t.toMigrate,
			migrated: t.migrated,
			notMigrated: t.notMigrated,
			migratedBytes: t.migratedBytes === null ? null : BigInt(Math.round(t.migratedBytes)),
			failureReason: t.failureReason || null,
			importedAt: new Date(),
			importedBy: actor
		};
		await db
			.insert(migrationTasks)
			.values({ mappingId: row.mappingId, ...values })
			.onConflictDoUpdate({ target: migrationTasks.mappingId, set: values });
		// Vollständig umgezogen → „migriert“; ein späterer Bericht mit Fehlern nimmt das zurück
		const done = taskVerdict(t) === 'ok';
		await db
			.update(mappings)
			.set({ status: done ? 'migrated' : 'provisioned' })
			.where(
				and(eq(mappings.id, row.mappingId), eq(mappings.status, done ? 'provisioned' : 'migrated'))
			);
	}
	const check = await saveReportCheck(areaId, rows, parsed.rows, actor);
	return {
		ok: true,
		matched,
		unmatched: unmatched.slice(0, 10),
		unmatchedCount: unmatched.length,
		check
	};
}

/**
 * Gegenprobe zum Bericht speichern: Aufgaben im Bericht gegen die erwartete Liste des Bereichs.
 * Aufgaben anderer Bereiche (gemeinsamer Upload) sind in Ordnung.
 */
async function saveReportCheck(
	areaId: string,
	rows: { source: string; site: string; folder: string }[],
	tasks: { source: string; destination: string }[],
	actor: string
): Promise<ReportCheck> {
	const db = getDb();
	const others = await db
		.select({ unc: sources.uncPath, path: mappings.sourcePath })
		.from(mappings)
		.innerJoin(sources, eq(sources.id, mappings.sourceId))
		.where(and(isNotNull(mappings.areaId), ne(mappings.areaId, areaId)));
	const check = checkReport(
		rows.map((r) => ({ source: r.source, site: r.site, folder: r.folder })),
		tasks,
		others.map((o) => uncJoin(o.unc, o.path))
	);
	await db.insert(reportChecks).values({
		areaId,
		result: check,
		clean: reportCheckClean(check),
		tasks: tasks.length,
		createdBy: actor
	});
	return check;
}

/** Die jüngste Gegenprobe eines Bereichs; null, wenn noch kein Bericht importiert ist. */
export async function latestReportCheck(areaId: string) {
	const [row] = await getDb()
		.select()
		.from(reportChecks)
		.where(eq(reportChecks.areaId, areaId))
		.orderBy(desc(reportChecks.createdAt))
		.limit(1);
	if (!row) return null;
	return {
		at: row.createdAt,
		clean: row.clean,
		tasks: row.tasks,
		result: parseReportCheck(row.result)
	};
}

/**
 * Importiert „ItemFailureReport.csv“. Die Fehler der Ordner, die in der Datei vorkommen,
 * werden ersetzt: Der jüngste Bericht gilt.
 */
export async function importFailures(areaId: string, csv: string): Promise<ImportResult | null> {
	const rows = await areaRows(areaId);
	if (!rows) return null;
	const parsed = parseFailureReport(csv);
	if (!parsed.ok) return parsed;
	if (parsed.rows.length > MAX_FAILURES) {
		return {
			ok: false,
			error: `Die Datei hat mehr als ${MAX_FAILURES.toLocaleString('de-DE')} Zeilen. Teile sie je Aufgabe auf.`
		};
	}
	// Der tiefste Ordner des Bereichs, in dem die Datei liegt
	const sorted = [...rows].sort((a, b) => b.key.length - a.key.length);
	const unmatched: string[] = [];
	const fresh: (typeof migrationReports.$inferInsert)[] = [];
	for (const f of parsed.rows) {
		const key = sourceKey(f.source);
		const row = sorted.find((r) => key === r.key || key.startsWith(r.key + '\\'));
		if (!row) {
			unmatched.push(f.source);
			continue;
		}
		// Manche Berichte nennen als Quelle den Ordner der Aufgabe, andere die Datei selbst
		const endsWithName = f.itemName !== '' && key.endsWith('\\' + f.itemName.toLowerCase());
		fresh.push({
			mappingId: row.mappingId,
			path:
				endsWithName || !f.itemName
					? f.source
					: `${f.source.replace(/[\\/]+$/, '')}\\${f.itemName}`,
			result: f.kind,
			message: f.message,
			category: f.category || null,
			errorCode: f.errorCode || null
		});
	}
	const db = getDb();
	const touched = [...new Set(fresh.map((f) => f.mappingId!))];
	await db.transaction(async (tx) => {
		if (touched.length > 0) {
			await tx.delete(migrationReports).where(inArray(migrationReports.mappingId, touched));
		}
		for (let i = 0; i < fresh.length; i += 1000) {
			await tx.insert(migrationReports).values(fresh.slice(i, i + 1000));
		}
	});
	return {
		ok: true,
		matched: fresh.length,
		unmatched: [...new Set(unmatched)].slice(0, 10),
		unmatchedCount: unmatched.length
	};
}

export interface ReconcileRow {
	mappingId: string;
	areaName: string;
	sourceName: string;
	sourcePath: string;
	target: string;
	/** Dateien im Ordner laut letztem Scan (mit allen Unterordnern) */
	scanFiles: number | null;
	task: {
		status: string;
		toMigrate: number | null;
		migrated: number | null;
		notMigrated: number | null;
		failureReason: string | null;
		importedAt: Date;
	} | null;
	verdict: TaskVerdict;
	failures: Record<FailureKind, number>;
}

/** Abgleich je zugeordnetem Ordner des Bereichs: Plan, Scan und Bericht nebeneinander. */
export async function areaReconciliation(areaId: string) {
	const plan = await areaExport(areaId);
	if (!plan) return null;
	const db = getDb();
	const ids = plan.rows.map((r) => r.mappingId);
	const scanId = await latestScanId();
	const [tasks, counts, sizes] = await Promise.all([
		ids.length
			? db.select().from(migrationTasks).where(inArray(migrationTasks.mappingId, ids))
			: [],
		ids.length
			? db
					.select({
						mappingId: migrationReports.mappingId,
						result: migrationReports.result,
						n: sql<number>`count(*)::int`
					})
					.from(migrationReports)
					.where(inArray(migrationReports.mappingId, ids))
					.groupBy(migrationReports.mappingId, migrationReports.result)
			: [],
		ids.length && scanId
			? db
					.select({ mappingId: mappings.id, files: folders.filesTotal })
					.from(mappings)
					.innerJoin(
						folders,
						and(
							eq(folders.scanId, scanId),
							eq(folders.sourceId, mappings.sourceId),
							eq(folders.path, mappings.sourcePath)
						)
					)
					.where(inArray(mappings.id, ids))
			: []
	]);
	const rows: ReconcileRow[] = plan.rows.map((r) => {
		const task = tasks.find((t) => t.mappingId === r.mappingId) ?? null;
		const failures: Record<FailureKind, number> = { transient: 0, permanent: 0, unknown: 0 };
		for (const c of counts) {
			if (c.mappingId === r.mappingId && c.result in failures) {
				failures[c.result as FailureKind] = c.n;
			}
		}
		return {
			mappingId: r.mappingId,
			areaName: r.areaName,
			sourceName: r.sourceName,
			sourcePath: r.sourcePath,
			target: r.target,
			scanFiles: sizes.find((s) => s.mappingId === r.mappingId)?.files ?? null,
			task: task && {
				status: task.status,
				toMigrate: task.toMigrate,
				migrated: task.migrated,
				notMigrated: task.notMigrated,
				failureReason: task.failureReason,
				importedAt: task.importedAt
			},
			verdict: taskVerdict(task),
			failures
		};
	});
	const count = (v: TaskVerdict) => rows.filter((r) => r.verdict === v).length;
	return {
		area: plan.area,
		rows,
		summary: {
			ok: count('ok'),
			failed: count('failed'),
			running: count('running'),
			missing: count('missing')
		},
		/** Alles umgezogen: Der Bereich kann abgeschlossen werden */
		complete: rows.length > 0 && rows.every((r) => r.verdict === 'ok')
	};
}

/** Fehler einzelner Dateien des Bereichs, dauerhafte zuerst. */
export async function areaFailures(areaId: string, limit = 200) {
	const plan = await areaExport(areaId);
	if (!plan || plan.rows.length === 0) return [];
	const area = new Map(plan.rows.map((r) => [r.mappingId, r.areaName]));
	const rows = await getDb()
		.select()
		.from(migrationReports)
		.where(inArray(migrationReports.mappingId, [...area.keys()]))
		.orderBy(
			sql`case ${migrationReports.result} when 'permanent' then 0 when 'unknown' then 1 else 2 end`,
			migrationReports.path
		)
		.limit(limit);
	return rows.map((r) => ({
		id: r.id,
		areaName: area.get(r.mappingId ?? '') ?? '',
		path: r.path ?? '',
		kind: r.result as FailureKind,
		message: r.message ?? '',
		category: r.category ?? '',
		errorCode: r.errorCode ?? ''
	}));
}
