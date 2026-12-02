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
		| '/it/vorschlaege'
		| '/it/zustaendigkeiten'
		| '/it/rueckfragen'
		| '/it/wellen'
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
		db.select({ releaseStatus: areas.releaseStatus, waveId: areas.waveId }).from(areas),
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
	const [noWave] = await db
		.select({ n: count() })
		.from(areas)
		.where(and(isNull(areas.waveId), eq(areas.releaseStatus, 'released')));
	return {
		hasScan: scanId !== null,
		sources: sourceCount.n,
		unmapped: unmapped.length,
		mapped: mapped.n,
		areas: areaRows.length,
		areasReleased: areaRows.filter((a) => a.releaseStatus === 'released').length,
		areasWithoutOwner: noOwner.n,
		releasedWithoutWave: noWave.n,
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
			title: `${n(f.unmapped, 'Ordner hat', 'Ordner haben')} noch kein Ziel.`,
			text: 'Für jeden gibt es einen Vorschlag aus den bisherigen Rechten.',
			path: '/it/vorschlaege',
			label: 'Vorschläge ansehen'
		};
	}
	if (f.areasWithoutOwner > 0) {
		return {
			title: `${n(f.areasWithoutOwner, 'Bereich hat', 'Bereiche haben')} noch niemanden, der verantwortlich ist.`,
			text: 'Erst dann kann der Bereich abstimmen und freigeben.',
			path: '/it/zustaendigkeiten',
			label: 'Zuständige eintragen'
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
	if (f.releasedWithoutWave > 0) {
		return {
			title: `${n(f.releasedWithoutWave, 'freigegebener Bereich hat', 'freigegebene Bereiche haben')} noch keine Welle.`,
			text: 'Die Welle legt den Umzugstermin fest.',
			path: '/it/wellen',
			label: 'Wellen planen'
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
	return null;
}
