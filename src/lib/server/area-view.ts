/**
 * Bereichsansicht für Verantwortliche und Vertretung (docs/spec.md, Abschnitt 9).
 * Alle Funktionen arbeiten nur innerhalb des angegebenen Bereichs.
 */
import { and, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { stepReference } from '../area-help.ts';
import {
	AREA_RULES,
	isAreaRule,
	AREA_RULE_ORDER,
	SPECIAL_RULES,
	areaHint,
	formatBytes,
	ruleInfo
} from '../findings.ts';
import { MAX_TARGET_PATH } from '../mapping.ts';
import { lengthBudget, nameSuggestion, splitPath, userPath } from '../path-display.ts';
import { groupLongPaths, type LongPath } from '../path-groups.ts';
import { getDb } from './db/index.ts';
import { areaScopeOf, startsWith } from './db/paths.ts';
import { findings, mappings, requests, scans, sources } from './db/schema.ts';
import { latestScanId, listMappings } from './mappings.ts';
import { csvCell } from './report.ts';
import { createRequest } from './requests.ts';

/** Schritt 1: Zeilen des Bereichs mit Stand der Abstimmung. */
export async function areaStructure(areaId: string) {
	const db = getDb();
	const rows = (await listMappings()).filter((m) => m.areaId === areaId);
	const ids = rows.map((r) => r.id);
	const wishes = ids.length
		? await db
				.select()
				.from(requests)
				.where(
					and(
						eq(requests.areaId, areaId),
						eq(requests.kind, 'change'),
						inArray(requests.reference, ids),
						inArray(requests.status, ['open', 'answered'])
					)
				)
				.orderBy(desc(requests.createdAt))
		: [];
	return rows.map((m) => {
		const own = wishes.filter((w) => w.reference === m.id);
		return {
			id: m.id,
			sourceId: m.sourceId,
			sourceName: m.sourceName,
			sourcePath: m.sourcePath,
			target: m.target,
			filesTotal: m.filesTotal,
			bytesTotal: m.bytesTotal,
			missing: m.missing,
			/** Vom Bereich bestätigt */
			agreed: m.status !== 'draft',
			/** Nach der Abstimmung: nicht mehr änderbar */
			locked: m.status !== 'draft' && m.status !== 'agreed',
			/** Offene und beantwortete Änderungswünsche, neueste zuerst */
			wishes: own.map((w) => ({
				id: w.id,
				text: w.text,
				status: w.status,
				answer: w.answer,
				createdAt: w.createdAt
			})),
			openWish: own.some((w) => w.status === 'open')
		};
	});
}

export type StructureRow = Awaited<ReturnType<typeof areaStructure>>[number];

/** Fortschritt in Schritt 1. */
export function structureProgress(rows: StructureRow[]) {
	const agreed = rows.filter((r) => r.agreed).length;
	return { total: rows.length, agreed, done: rows.length > 0 && agreed === rows.length };
}

/** „Passt“: bestätigt eine Zeile. Liefert null, wenn sie nicht (mehr) bestätigt werden kann. */
export async function confirmMapping(areaId: string, mappingId: string) {
	const [row] = await getDb()
		.update(mappings)
		.set({ status: 'agreed', updatedAt: new Date() })
		.where(
			and(eq(mappings.id, mappingId), eq(mappings.areaId, areaId), eq(mappings.status, 'draft'))
		)
		.returning({ id: mappings.id, sourcePath: mappings.sourcePath });
	return row ?? null;
}

/** „Alles passt“: bestätigt alle Zeilen ohne offenen oder beantworteten Änderungswunsch. */
export async function confirmAll(areaId: string) {
	return getDb()
		.update(mappings)
		.set({ status: 'agreed', updatedAt: new Date() })
		.where(
			and(
				eq(mappings.areaId, areaId),
				eq(mappings.status, 'draft'),
				// Offene Wünsche und Antworten der IT entscheidet die Person einzeln
				sql`not exists (select 1 from request r where r.area_id = ${areaId} and r.kind = 'change'
					and r.status in ('open', 'answered') and r.reference = "mapping"."id"::text)`
			)
		)
		.returning({ id: mappings.id });
}

/** Nimmt die Bestätigung zurück, solange die Zeile noch nicht weiterverarbeitet ist. */
export async function unconfirmMapping(areaId: string, mappingId: string) {
	const [row] = await getDb()
		.update(mappings)
		.set({ status: 'draft', updatedAt: new Date() })
		.where(
			and(eq(mappings.id, mappingId), eq(mappings.areaId, areaId), eq(mappings.status, 'agreed'))
		)
		.returning({ id: mappings.id, sourcePath: mappings.sourcePath });
	return row ?? null;
}

/**
 * „Änderung wünschen“: legt eine Rückfrage an die IT an. Eine schon bestätigte
 * Zeile gilt damit wieder als offen.
 */
export async function requestChange(
	areaId: string,
	mappingId: string,
	text: string,
	accountId: string
) {
	const db = getDb();
	const [row] = await db
		.select({ id: mappings.id, status: mappings.status })
		.from(mappings)
		.where(and(eq(mappings.id, mappingId), eq(mappings.areaId, areaId)))
		.limit(1);
	if (!row || (row.status !== 'draft' && row.status !== 'agreed')) return null;
	if (row.status === 'agreed') {
		await db
			.update(mappings)
			.set({ status: 'draft', updatedAt: new Date() })
			.where(eq(mappings.id, mappingId));
	}
	return createRequest({
		areaId,
		kind: 'change',
		reference: mappingId,
		text,
		createdBy: accountId
	});
}

// ---------------------------------------------------------------------------
// Schritt 2: Dateien bereinigen
// ---------------------------------------------------------------------------

/** Wie viele Funde je Art die Seite direkt zeigt; alle stehen in der Liste zum Herunterladen */
export const AREA_FINDINGS_SHOWN = 25;

/**
 * Funde des Bereichs: Der Pfad liegt in einem Ordner des Bereichs, der umzieht.
 * Gibt es für einen Unterordner eine eigene Zeile, entscheidet die tiefste.
 * Die Ordner stehen als feste Werte in der Bedingung, damit der Index über den Pfad greift.
 */
export async function areaScope(areaId: string): Promise<SQL> {
	const all = await getDb()
		.select({
			sourceId: mappings.sourceId,
			sourcePath: mappings.sourcePath,
			areaId: mappings.areaId,
			targetKind: mappings.targetKind
		})
		.from(mappings);
	return areaScopeOf(areaId, all);
}

/** So viele zu lange Pfade wertet die Bündelung höchstens aus. */
const LONG_PATHS_READ = 5000;

/**
 * Schritt 2: zu lange Pfade des Bereichs, gebündelt nach dem Ordner, dessen Kürzen
 * am meisten bringt.
 */
export async function areaLongPaths(
	areaId: string,
	rule: 'path_length' | 'local_path_length' = 'path_length',
	/** Grenze der Regel: am Ziel fest, für den PC aus den Einstellungen der Prüfregeln */
	limit = MAX_TARGET_PATH
) {
	const scanId = await latestScanId();
	if (!scanId) return null;
	const scope = await areaScope(areaId);
	const rows = await getDb()
		.select({ path: findings.path, details: findings.details, sourceName: sources.name })
		.from(findings)
		.innerJoin(sources, eq(sources.id, findings.sourceId))
		.where(
			and(eq(findings.scanId, scanId), scope, eq(findings.rule, rule), eq(findings.status, 'open'))
		)
		.orderBy(sources.name, findings.path)
		.limit(LONG_PATHS_READ);
	if (rows.length === 0) return null;

	const bySource = new Map<string, LongPath[]>();
	let worst = 0;
	// Was der neue Ort in Teams selbst an Zeichen braucht: je nach Ziel verschieden
	let prefixMin = Infinity;
	let prefixMax = 0;
	let provisional = false;
	for (const r of rows) {
		const d = (r.details ?? {}) as {
			relLength?: number;
			total?: number;
			prefixLength?: number;
			provisional?: boolean;
		};
		const excess = Math.max(1, (d.total ?? limit + 1) - limit);
		if (excess > worst) worst = excess;
		if (typeof d.prefixLength === 'number') {
			prefixMin = Math.min(prefixMin, d.prefixLength);
			prefixMax = Math.max(prefixMax, d.prefixLength);
			if (d.provisional) provisional = true;
		}
		const list = bySource.get(r.sourceName) ?? [];
		list.push({ path: r.path, relLength: d.relLength ?? r.path.length, excess });
		bySource.set(r.sourceName, list);
	}
	// Je Quelle bündeln; die Reihenfolge innerhalb einer Quelle bleibt, weil die Ordner aufeinander aufbauen
	const perSource = [...bySource].map(([sourceName, items]) => ({
		sourceName,
		result: groupLongPaths(items)
	}));
	const groups = perSource.flatMap((s) =>
		s.result.groups.map((g) => ({ ...g, sourceName: s.sourceName }))
	);
	const rest = perSource.reduce((n, s) => n + s.result.rest, 0);
	return {
		groups,
		/** Ausgewertete Einträge; bei sehr vielen nur die ersten */
		total: rows.length,
		truncated: rows.length === LONG_PATHS_READ,
		/** Einträge, die danach noch zu lang sind */
		rest,
		/** Der längste Pfad liegt so viele Zeichen über der Grenze */
		worst,
		/** So viele Zeichen sind für den ganzen Weg erlaubt (am neuen Ort bzw. am PC) */
		limit,
		/**
		 * So viele Zeichen davon braucht der neue Ort selbst (kleinster und größter Wert über die
		 * Ziele des Bereichs); null, wenn die Funde das nicht nennen. `provisional`: noch geschätzt.
		 */
		prefix: Number.isFinite(prefixMin) ? { min: prefixMin, max: prefixMax, provisional } : null
	};
}

/** Schritt 2: offene Funde des Bereichs, gebündelt nach Art. */
/** `lean`: nur die Zahlen, ohne Beispiele je Art (für Checkliste und Übersicht). */
export async function areaFindingGroups(areaId: string, opts: { lean?: boolean } = {}) {
	const db = getDb();
	const scanId = await latestScanId();
	if (!scanId) return null;
	const [scan] = await db
		.select({ finishedAt: scans.finishedAt })
		.from(scans)
		.where(eq(scans.id, scanId))
		.limit(1);
	const base = and(eq(findings.scanId, scanId), await areaScope(areaId));
	const counts = await db
		.select({
			rule: findings.rule,
			severity: findings.severity,
			status: findings.status,
			n: sql<number>`count(*)::int`
		})
		.from(findings)
		.where(base)
		.groupBy(findings.rule, findings.severity, findings.status);

	const open = counts.filter((c) => c.status === 'open');
	const groups = [];
	for (const rule of AREA_RULE_ORDER) {
		const own = open.filter((c) => c.rule === rule);
		const count = own.reduce((n, c) => n + c.n, 0);
		if (count === 0) continue;
		const items = opts.lean
			? []
			: await db
					.select({ path: findings.path, details: findings.details, sourceName: sources.name })
					.from(findings)
					.innerJoin(sources, eq(sources.id, findings.sourceId))
					.where(and(base, eq(findings.rule, rule), eq(findings.status, 'open')))
					.orderBy(sources.name, findings.path)
					.limit(AREA_FINDINGS_SHOWN);
		groups.push({
			rule,
			blocker: own.some((c) => c.severity === 'blocker'),
			count,
			items: items.map((i) => ({
				path: i.path,
				sourceName: i.sourceName,
				hint: areaHint(rule, i.path, i.details)
			}))
		});
	}
	// Blocker zuerst
	groups.sort((a, b) => Number(b.blocker) - Number(a.blocker));
	const sum = (pick: (c: (typeof counts)[number]) => boolean) =>
		counts.filter(pick).reduce((n, c) => n + c.n, 0);
	const category = (rule: string) => ruleInfo(rule).category;
	return {
		scanFinishedAt: scan?.finishedAt ?? null,
		groups,
		/** Funde, die den Umzug verhindern */
		blockers: groups.filter((g) => g.blocker).reduce((n, g) => n + g.count, 0),
		/** Große Dateien und besondere Dateitypen: Entscheidung in Schritt 4 */
		later: sum((c) => c.status === 'open' && ['size', 'type'].includes(category(c.rule))),
		/** Nicht lesbar: klärt die IT */
		unreadable: sum((c) => c.status === 'open' && category(c.rule) === 'access'),
		/** Systemdateien, die nicht mit umziehen */
		excluded: sum((c) => category(c.rule) === 'auto'),
		/** Von der IT als Ausnahme anerkannt */
		exceptions: sum((c) => c.status === 'exception')
	};
}

/** So viele Ordner zeigt Schritt 2 je Art auf einmal, und so viele Einträge je Ordner */
export const FOLDERS_SHOWN = 10;
export const FOLDER_ITEMS_SHOWN = 5;
export const FOLDER_ITEMS_PAGE = 20;

export interface FindingItem {
	name: string;
	/** Der Eintrag ist ein Ordner, sonst eine Datei */
	isFolder: boolean;
	/** Kurzer Zusatz, z. B. „8 Zeichen zu lang“ */
	hint: string;
	/** Name, den Teams annimmt; leer, wenn es keinen Vorschlag gibt */
	suggestion: string;
}

export interface FindingFolder {
	sourceId: string;
	sourceName: string;
	/** Ordner, in dem die Einträge liegen; leer auf der obersten Ebene des Laufwerks */
	folder: string;
	/** Der Ordner, wie ihn die Nutzer im Explorer sehen; null ohne Angabe an der Quelle */
	userPath: string | null;
	count: number;
	items: FindingItem[];
}

/** Ordner eines Funds: alles vor dem letzten Schrägstrich. Nur zum Bündeln, nicht zum Suchen. */
const FOLDER_OF = sql`(case when position('/' in "finding"."path") = 0 then ''
	else left("finding"."path", length("finding"."path") - position('/' in reverse("finding"."path"))) end)`;

const toItem = (
	rule: string,
	path: string,
	details: unknown,
	isFolder: boolean,
	localLimit = 0
): FindingItem => {
	const { name } = splitPath(path);
	const suggestion = nameSuggestion(rule, name);
	// Der Namensvorschlag steht eigens da; als Hinweis bleibt nur, was kein Vorschlag ist
	const budget =
		rule === 'path_length'
			? lengthBudget(details, MAX_TARGET_PATH)
			: rule === 'local_path_length' && localLimit > 0
				? lengthBudget(details, localLimit)
				: '';
	const hint = suggestion ? '' : budget || areaHint(rule, path, details);
	return { name, isFolder, hint: hint.startsWith('Vorschlag:') ? '' : hint, suggestion };
};

/**
 * Schritt 2: die offenen Funde des Bereichs je Art, gebündelt nach dem Ordner, in dem sie
 * liegen. Je Art kommen die Ordner mit den meisten Einträgen und je Ordner die ersten
 * Einträge; alles in zwei Abfragen, unabhängig von der Zahl der Ordner.
 */
export async function areaFindingFolders(areaId: string, localLimit = 0) {
	const scanId = await latestScanId();
	if (!scanId) return null;
	const db = getDb();
	const scope = await areaScope(areaId);
	const rules = sql.join(
		AREA_RULE_ORDER.map((r) => sql`${r}`),
		sql`, `
	);
	const base = sql`
		with f as (
			select "finding"."rule", "finding"."source_id", "finding"."path", "finding"."details",
				${FOLDER_OF} as folder
			from "finding"
			where "finding"."scan_id" = ${scanId} and "finding"."status" = 'open'
				and "finding"."rule" in (${rules}) and ${scope}
		),
		c as (select rule, source_id, folder, count(*)::int as n from f group by rule, source_id, folder),
		r as (
			select c.*, row_number() over (partition by rule order by n desc, folder) as rk,
				(count(*) over (partition by rule))::int as folders
			from c
		)`;
	const [folderRows, itemRows] = await Promise.all([
		db.execute(sql`${base}
			select r.rule, r.source_id, s.name as source_name, s.user_path, r.folder, r.n, r.folders
			from r join "source" s on s.id = r.source_id
			where r.rk <= ${FOLDERS_SHOWN} order by r.rule, r.rk`),
		db.execute(sql`${base},
			i as (
				select f.*, row_number() over (
					partition by f.rule, f.source_id, f.folder order by f.path collate "C") as rn
				from f join r on r.rule = f.rule and r.source_id = f.source_id and r.folder = f.folder
				where r.rk <= ${FOLDERS_SHOWN}
			)
			select i.rule, i.source_id, i.folder, i.path, i.details,
				exists (select 1 from "folder" d where d.scan_id = ${scanId}
					and d.source_id = i.source_id and d.path = i.path) as is_folder
			from i where i.rn <= ${FOLDER_ITEMS_SHOWN} order by i.rule, i.source_id, i.folder, i.rn`)
	]);
	const out = new Map<string, { folders: FindingFolder[]; folderCount: number }>();
	const byKey = new Map<string, FindingFolder>();
	for (const row of folderRows as unknown as {
		rule: string;
		source_id: string;
		source_name: string;
		user_path: string | null;
		folder: string;
		n: number;
		folders: number;
	}[]) {
		const group = out.get(row.rule) ?? { folders: [], folderCount: row.folders };
		const folder: FindingFolder = {
			sourceId: row.source_id,
			sourceName: row.source_name,
			folder: row.folder,
			userPath: userPath(row.user_path, row.folder),
			count: row.n,
			items: []
		};
		group.folders.push(folder);
		out.set(row.rule, group);
		byKey.set(`${row.rule}\n${row.source_id}\n${row.folder}`, folder);
	}
	for (const row of itemRows as unknown as {
		rule: string;
		source_id: string;
		folder: string;
		path: string;
		details: unknown;
		is_folder: boolean;
	}[]) {
		byKey
			.get(`${row.rule}\n${row.source_id}\n${row.folder}`)
			?.items.push(toItem(row.rule, row.path, row.details, row.is_folder, localLimit));
	}
	return out;
}

/**
 * Weitere Einträge eines Ordners für Schritt 2 („weitere zeigen“): nur Einträge direkt in
 * diesem Ordner, ab der Stelle `offset`. Leer, wenn der Ordner nicht zum Bereich gehört.
 */
export async function areaFolderItems(
	areaId: string,
	rule: string,
	sourceId: string,
	folder: string,
	offset: number,
	localLimit = 0
): Promise<FindingItem[]> {
	const scanId = await latestScanId();
	if (!scanId || !isAreaRule(rule)) return [];
	const scope = await areaScope(areaId);
	// Direkt im Ordner: beginnt mit „Ordner/“ und hat danach keinen Schrägstrich mehr
	const prefix = folder === '' ? '' : `${folder}/`;
	const rows = await getDb().execute(sql`
		select "finding"."path", "finding"."details",
			exists (select 1 from "folder" d where d.scan_id = ${scanId}
				and d.source_id = "finding"."source_id" and d.path = "finding"."path") as is_folder
		from "finding"
		where "finding"."scan_id" = ${scanId} and "finding"."status" = 'open'
			and "finding"."rule" = ${rule} and "finding"."source_id" = ${sourceId}
			and ${startsWith('finding', prefix)}
			and position('/' in substr("finding"."path", ${prefix.length + 1})) = 0
			and ${scope}
		order by "finding"."path" collate "C"
		limit ${FOLDER_ITEMS_PAGE} offset ${Math.max(0, Math.floor(offset))}`);
	return (rows as unknown as { path: string; details: unknown; is_folder: boolean }[]).map((r) =>
		toItem(rule, r.path, r.details, r.is_folder, localLimit)
	);
}

const sizeHint = (details: unknown) => {
	const bytes = (details as { bytes?: number } | null)?.bytes;
	return typeof bytes === 'number' ? formatBytes(bytes) : '';
};

/** Liste zum Herunterladen: alle offenen Funde des Bereichs, auf Wunsch nur eine Art. */
export async function areaFindingsCsv(areaId: string, rule: string | null) {
	const scanId = await latestScanId();
	const rules = rule ? [rule] : AREA_RULE_ORDER;
	const scope = await areaScope(areaId);
	const rows = scanId
		? await getDb()
				.select({
					path: findings.path,
					rule: findings.rule,
					severity: findings.severity,
					details: findings.details,
					sourceName: sources.name
				})
				.from(findings)
				.innerJoin(sources, eq(sources.id, findings.sourceId))
				.where(
					and(
						eq(findings.scanId, scanId),
						scope,
						eq(findings.status, 'open'),
						inArray(findings.rule, rules)
					)
				)
				.orderBy(findings.rule, sources.name, findings.path)
				.limit(100_000)
		: [];
	const head = [
		'Art',
		'Muss vor dem Umzug behoben werden',
		'Laufwerk',
		'Ordner',
		'Name',
		'Hinweis',
		'So behebst du es'
	];
	const lines = [head.map(csvCell).join(';')];
	for (const r of rows) {
		const i = r.path.lastIndexOf('/');
		lines.push(
			[
				AREA_RULES[r.rule]?.title ?? SPECIAL_RULES[r.rule]?.title ?? r.rule,
				r.severity === 'blocker' ? 'ja' : 'nein',
				r.sourceName,
				i < 0 ? '' : r.path.slice(0, i),
				r.path.slice(i + 1),
				areaHint(r.rule, r.path, r.details) || sizeHint(r.details),
				AREA_RULES[r.rule]?.how ?? SPECIAL_RULES[r.rule]?.why ?? ''
			]
				.map(csvCell)
				.join(';')
		);
	}
	return { rows: rows.length, csv: `${String.fromCharCode(0xfeff)}${lines.join('\r\n')}\r\n` };
}

/** „IT um Hilfe bitten“ zu einer Art von Funden. */
export async function requestHelp(areaId: string, rule: string, text: string, accountId: string) {
	if (!isAreaRule(rule)) return null;
	return createRequest({ areaId, kind: 'help', reference: rule, text, createdBy: accountId });
}

/** Offene und beantwortete Bitten um Hilfe des Bereichs, neueste zuerst. */
/** Bitte um Hilfe zu einem ganzen Schritt (1 bis 5) oder allgemein (0). */
export async function requestStepHelp(
	areaId: string,
	step: number,
	text: string,
	accountId: string
) {
	const reference = stepReference(step);
	if (!reference) return null;
	return createRequest({ areaId, kind: 'help', reference, text, createdBy: accountId });
}
export async function areaHelpRequests(areaId: string) {
	return getDb()
		.select({
			id: requests.id,
			rule: requests.reference,
			text: requests.text,
			status: requests.status,
			answer: requests.answer,
			createdAt: requests.createdAt
		})
		.from(requests)
		.where(
			and(
				eq(requests.areaId, areaId),
				eq(requests.kind, 'help'),
				inArray(requests.status, ['open', 'answered'])
			)
		)
		.orderBy(desc(requests.createdAt));
}
