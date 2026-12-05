/** Abfragen für den Prüfbericht (docs/spec.md, Abschnitt 9). */
import { and, desc, eq, ilike, inArray, sql, type SQL } from 'drizzle-orm';
import { isSeverity, rulesOfCategory, ruleInfo, SEVERITY_LABEL } from '../findings.ts';
import { getDb } from './db/index.ts';
import { within } from './db/paths.ts';
import { forgetFindingStats, rememberFindingStat } from './finding-cache.ts';
import { findings, folders, scans, sources } from './db/schema.ts';

export const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

export interface Filters {
	category?: string;
	severity?: string;
	sourceId?: string;
	/** Ordner auf oberster Ebene der Quelle („Abteilung“) */
	top?: string;
	q?: string;
	status?: string;
}

/** Filter aus der Adresse lesen, nur gültige Werte übernehmen. */
export function parseFilters(params: URLSearchParams): Filters {
	const f: Filters = {};
	const category = params.get('kategorie');
	if (category && rulesOfCategory(category).length > 0) f.category = category;
	const severity = params.get('stufe');
	if (severity && isSeverity(severity)) f.severity = severity;
	const source = params.get('quelle');
	if (isUuid(source)) f.sourceId = source;
	const top = params.get('ordner')?.slice(0, 255);
	if (top) f.top = top;
	const q = params.get('suche')?.trim().slice(0, 200);
	if (q) f.q = q;
	const status = params.get('status');
	if (status === 'open' || status === 'exception') f.status = status;
	return f;
}

const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

function conditions(scanId: string, f: Filters): SQL[] {
	const c: SQL[] = [eq(findings.scanId, scanId)];
	if (f.category) c.push(inArray(findings.rule, rulesOfCategory(f.category)));
	if (f.severity) c.push(eq(findings.severity, f.severity));
	if (f.sourceId) c.push(eq(findings.sourceId, f.sourceId));
	if (f.top) c.push(within('finding', f.top));
	if (f.q) c.push(ilike(findings.path, `%${escapeLike(f.q)}%`));
	if (f.status) c.push(eq(findings.status, f.status));
	return c;
}

/** Letzter abgeschlossener Scan und, falls vorhanden, ein gerade laufender. */
export async function scanState() {
	const db = getDb();
	const [latest] = await db
		.select()
		.from(scans)
		.where(eq(scans.status, 'done'))
		.orderBy(desc(scans.startedAt))
		.limit(1);
	const [last] = await db.select().from(scans).orderBy(desc(scans.startedAt)).limit(1);
	return {
		latest: latest ?? null,
		running: last?.status === 'running' ? last : null,
		lastFailed: last?.status === 'failed' ? last : null
	};
}

/** Zahl der betroffenen Dateien bzw. Ordner (ausgeschlossene Dateien sind je Ordner gebündelt). */
const affected = sql<number>`coalesce(sum(coalesce((${findings.details}->>'count')::int, 1)), 0)::int`;

// Die Kennzahlen zählen alle Funde. Sie ändern sich nur durch einen Scan, eine neue Prüfung
// eines Bereichs oder eine Ausnahme; deshalb kurz merken (siehe finding-cache.ts).
export const forgetKpis = forgetFindingStats;

export async function kpis(scanId: string) {
	return rememberFindingStat(`kpis:${scanId}`, () => computeKpis(scanId));
}

async function computeKpis(scanId: string) {
	const rows = await getDb()
		.select({
			severity: findings.severity,
			rule: findings.rule,
			status: findings.status,
			n: affected
		})
		.from(findings)
		.where(eq(findings.scanId, scanId))
		.groupBy(findings.severity, findings.rule, findings.status);
	const out = { blocker: 0, blockerOpen: 0, warning: 0, excluded: 0, pathLength: 0, localPath: 0 };
	const byCategory: Record<string, number> = {};
	for (const r of rows) {
		if (r.severity === 'blocker') {
			out.blocker += r.n;
			if (r.status === 'open') out.blockerOpen += r.n;
		} else if (r.severity === 'warning') out.warning += r.n;
		else out.excluded += r.n;
		if (r.rule === 'path_length') out.pathLength += r.n;
		if (r.rule === 'local_path_length') out.localPath += r.n;
		const cat = ruleInfo(r.rule).category;
		byCategory[cat] = (byCategory[cat] ?? 0) + r.n;
	}
	return { ...out, byCategory, total: out.blocker + out.warning + out.excluded };
}

const columns = {
	id: findings.id,
	path: findings.path,
	rule: findings.rule,
	severity: findings.severity,
	details: findings.details,
	status: findings.status,
	exceptionReason: findings.exceptionReason,
	sourceName: sources.name,
	uncPath: sources.uncPath
};

/** Blocker zuerst, dann Warnungen, dann Ausgeschlossenes; innerhalb nach Pfad. */
// Genau die Ausdrücke des Index finding_scan_order_idx: So liest die Datenbank nur die Seite,
// die gezeigt wird, statt alle Funde zu sortieren. Innerhalb einer Schwere nach Quelle und Pfad.
const order = [
	sql`(case ${findings.severity} when 'blocker' then 0 when 'warning' then 1 else 2 end)`,
	findings.sourceId,
	sql`${findings.path} collate "C"`
];

export async function listFindings(scanId: string, f: Filters, page = 1) {
	const db = getDb();
	const where = and(...conditions(scanId, f));
	const [{ n }] = await db
		.select({ n: sql<number>`count(*)::int` })
		.from(findings)
		.where(where);
	const rows = await db
		.select({
			...columns,
			// Ordner oder Datei: Der letzte Scan kennt unter diesem Pfad einen Ordner. Ausgelassene
			// Systemordner stehen nicht im Scan, sind aber immer Ordner.
			isFolder: sql<boolean>`"finding"."rule" = 'excluded_system_dir' or exists (select 1 from "folder" d where d.scan_id = "finding"."scan_id"
				and d.source_id = "finding"."source_id" and d.path = "finding"."path")`
		})
		.from(findings)
		.innerJoin(sources, eq(sources.id, findings.sourceId))
		.where(where)
		.orderBy(...order)
		.limit(PAGE_SIZE)
		.offset((Math.max(1, page) - 1) * PAGE_SIZE);
	return { rows, total: n, pages: Math.max(1, Math.ceil(n / PAGE_SIZE)) };
}

/** Alle Treffer für den Export (höchstens `limit`). */
export async function exportFindings(scanId: string, f: Filters, limit = 200_000) {
	return getDb()
		.select(columns)
		.from(findings)
		.innerJoin(sources, eq(sources.id, findings.sourceId))
		.where(and(...conditions(scanId, f)))
		.orderBy(...order)
		.limit(limit);
}

export async function getFinding(scanId: string, id: string) {
	const [row] = await getDb()
		.select(columns)
		.from(findings)
		.innerJoin(sources, eq(sources.id, findings.sourceId))
		.where(and(eq(findings.scanId, scanId), eq(findings.id, id)))
		.limit(1);
	return row ?? null;
}

/** Quellen und ihre Ordner auf oberster Ebene. */
export async function filterOptions(scanId: string) {
	const db = getDb();
	// Aus den Ordnern der obersten Ebene, nicht aus allen Funden: bei vielen Funden sonst langsam
	const tops = await db
		.selectDistinct({ top: folders.path })
		.from(folders)
		.where(and(eq(folders.scanId, scanId), eq(folders.depth, 1)))
		.orderBy(folders.path)
		.limit(500);
	const src = await db
		.select({ id: sources.id, name: sources.name })
		.from(sources)
		.orderBy(sources.name);
	return { tops: tops.map((t) => t.top).filter(Boolean), sources: src };
}

/** Fund als Ausnahme markieren bzw. die Ausnahme aufheben. Gibt den Stand vorher zurück. */
export async function setException(id: string, reason: string | null, accountId: string) {
	forgetKpis();
	const db = getDb();
	const [before] = await db
		.select({
			status: findings.status,
			reason: findings.exceptionReason,
			path: findings.path,
			rule: findings.rule
		})
		.from(findings)
		.where(eq(findings.id, id))
		.limit(1);
	if (!before) return null;
	await db
		.update(findings)
		.set(
			reason === null
				? { status: 'open', exceptionReason: null, exceptionBy: null }
				: { status: 'exception', exceptionReason: reason, exceptionBy: accountId }
		)
		.where(eq(findings.id, id));
	return before;
}

type ExportRow = Awaited<ReturnType<typeof exportFindings>>[number];

/** Zelle für CSV: Anführungszeichen verdoppeln, Formeln entschärfen (CSV-Injection). */
export function csvCell(value: unknown): string {
	let s = value === null || value === undefined ? '' : String(value);
	if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
	return `"${s.replace(/"/g, '""')}"`;
}

/** CSV für Excel (Semikolon, BOM), eine Zeile je Fund. */
export function toCsv(rows: ExportRow[]): string {
	const head = [
		'Stufe',
		'Kategorie',
		'Quelle',
		'Ordner',
		'Pfad',
		'Anzahl',
		'Problem',
		'Vorschlag',
		'Status'
	];
	const lines = [head.map(csvCell).join(';')];
	for (const r of rows) {
		const info = ruleInfo(r.rule);
		const details = r.details as { count?: number };
		lines.push(
			[
				SEVERITY_LABEL[r.severity] ?? r.severity,
				info.label,
				r.sourceName,
				r.path.split('/')[0],
				r.path,
				details.count ?? 1,
				info.problem,
				info.fix,
				r.status === 'exception' ? `Ausnahme: ${r.exceptionReason ?? ''}` : 'offen'
			]
				.map(csvCell)
				.join(';')
		);
	}
	return `${String.fromCharCode(0xfeff)}${lines.join('\r\n')}\r\n`;
}
