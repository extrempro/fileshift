/**
 * „Als Nächstes“ für die IT: genau ein Hinweis, was im Ablauf als Nächstes zu tun
 * ist (docs/gestaltung.md). Die Reihenfolge folgt dem Menü: Analyse, Planung,
 * Abstimmung, Umzug.
 */
import { and, count, eq, isNull, sql } from 'drizzle-orm';
import { getDb } from './db/index.ts';
import { areaRoles, areas, mappings, provisionedTeams, sources } from './db/schema.ts';
import { latestScanId, unmappedTopFolders } from './mappings.ts';
import { openRequestCount } from './requests.ts';

export interface NextStep {
	title: string;
	text: string;
	/** Fester Pfad der Seite; die Oberfläche baut daraus die Adresse */
	path:
		| '/it/quellen'
		| '/it/pruefbericht'
		| '/it/einrichten'
		| '/it?zeige=it'
		| '/it?zeige=overdue'
		| '/it/rueckfragen'
		| '/it/teams';
	label: string;
}

const n = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

/** Zahlen für den Ablauf auf der Übersicht. */
export async function flowNumbers() {
	const db = getDb();
	const [
		scanId,
		unmapped,
		[sourceCount],
		[mapped],
		areaRows,
		[noOwner],
		teamNames,
		[teamsReady],
		requests
	] = await Promise.all([
		latestScanId(),
		unmappedTopFolders(),
		db.select({ n: count() }).from(sources).where(eq(sources.active, true)),
		db.select({ n: count() }).from(mappings),
		db.select({ releaseStatus: areas.releaseStatus, phase: areas.phase }).from(areas),
		db
			.select({ n: count() })
			.from(areas)
			.where(
				sql`not exists (select 1 from ${areaRoles} r where r.area_id = ${areas.id} and r.role = 'owner')`
			),
		db
			.selectDistinct({ name: sql<string>`lower(trim(${mappings.teamName}))` })
			.from(mappings)
			.where(and(eq(mappings.targetKind, 'team'), sql`${mappings.teamName} is not null`)),
		db.select({ n: count() }).from(provisionedTeams).where(eq(provisionedTeams.status, 'ready')),
		openRequestCount()
	]);
	const [done] = await db.select({ n: count() }).from(mappings).where(eq(mappings.status, 'done'));
	const [releasedNotProvisioned] = await db
		.select({ n: count() })
		.from(mappings)
		.where(and(eq(mappings.status, 'released'), eq(mappings.targetKind, 'team')));
	// Freigegeben, Teams stehen, aber noch kein Tag des Umzugs
	const [noDate] = await db
		.select({ n: count() })
		.from(areas)
		.where(
			and(
				isNull(areas.cutoverDate),
				eq(areas.releaseStatus, 'released'),
				eq(areas.phase, 'preparation')
			)
		);
	const [overdue] = await db
		.select({ n: count() })
		.from(areas)
		.where(
			sql`${areas.dueDate} is not null and ${areas.dueDate} < date_trunc('day', now()) and ${areas.releaseStatus} <> 'released'`
		);
	return {
		hasScan: scanId !== null,
		sources: sourceCount.n,
		unmapped: unmapped.length,
		mapped: mapped.n,
		areas: areaRows.length,
		areasReleased: areaRows.filter((a) => a.releaseStatus === 'released').length,
		areasWithoutOwner: noOwner.n,
		releasedWithoutDate: noDate.n,
		overdue: overdue.n,
		teams: teamNames.length,
		teamsReady: teamsReady.n,
		rowsToProvision: releasedNotProvisioned.n,
		rowsDone: done.n,
		openRequests: requests
	};
}

export type FlowNumbers = Awaited<ReturnType<typeof flowNumbers>>;

/** Der eine nächste Schritt; null, wenn gerade nichts ansteht. */
export function itNextStep(f: FlowNumbers): NextStep | null {
	if (f.sources === 0) {
		return {
			title: 'Erste Freigabe einrichten.',
			text: 'Ohne Quelle gibt es nichts zu prüfen.',
			path: '/it/quellen',
			label: 'Zu den Quellen'
		};
	}
	if (!f.hasScan) {
		return {
			title: 'Laufwerke zum ersten Mal prüfen.',
			text: 'Die Prüfung zeigt Umfang, Rechte und Hindernisse.',
			path: '/it/pruefbericht',
			label: 'Zum Prüfbericht'
		};
	}
	if (f.unmapped > 0) {
		return {
			title: `${n(f.unmapped, 'Ordner hat', 'Ordner haben')} noch keinen Bereich.`,
			text: 'Im Ordnerbaum machst du aus Ordnern Bereiche; für viele gibt es einen Vorschlag.',
			path: '/it/einrichten',
			label: 'Bereiche einrichten'
		};
	}
	if (f.areasWithoutOwner > 0) {
		return {
			title: `${n(f.areasWithoutOwner, 'Bereich hat', 'Bereiche haben')} noch niemanden, der verantwortlich ist.`,
			text: 'Erst dann kann der Bereich abstimmen und freigeben.',
			path: '/it?zeige=it',
			label: 'In der Liste zeigen'
		};
	}
	if (f.openRequests > 0) {
		return {
			title: `${n(f.openRequests, 'Rückfrage wartet', 'Rückfragen warten')} auf deine Antwort.`,
			text: 'Die Bereiche kommen sonst nicht weiter.',
			path: '/it/rueckfragen',
			label: 'Rückfragen ansehen'
		};
	}
	if (f.rowsToProvision > 0) {
		return {
			title: 'Freigegebene Bereiche warten auf ihre Teams.',
			text: 'Fang mit einem einzelnen Team an.',
			path: '/it/teams',
			label: 'Teams anlegen'
		};
	}
	if (f.releasedWithoutDate > 0) {
		return {
			title: `${n(f.releasedWithoutDate, 'freigegebener Bereich hat', 'freigegebene Bereiche haben')} noch keinen Tag des Umzugs.`,
			text: 'Trag den Termin beim Bereich ein; danach kann die erste Kopie laufen.',
			path: '/it?zeige=it',
			label: 'In der Liste zeigen'
		};
	}
	if (f.overdue > 0) {
		return {
			title: `${n(f.overdue, 'Bereich hat', 'Bereiche haben')} die Frist überschritten.`,
			text: 'Frag nach oder verlängere die Frist.',
			path: '/it?zeige=overdue',
			label: 'In der Liste zeigen'
		};
	}
	return null;
}
