/**
 * Neue Ablage außerhalb von Teams: Plan je Bereich, Skript für die NAS und der Stand
 * der Schritt-für-Schritt-Seite. fileshift selbst schreibt nichts auf die NAS.
 */
import { createHash } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { SPECIAL_RULES } from '../findings.ts';
import {
	parseExtraEntries,
	NAS_DEFAULTS,
	aclAccount,
	groupName,
	areaFolderName,
	buildMoveScript,
	currentMoveStep,
	isScriptSafePath,
	missingNasSettings,
	nasPathOfUnc,
	parseNasSettings,
	parseResultLine,
	resultProblems,
	type MoveArea,
	type MoveMode,
	type MoveState,
	type NasSettings
} from '../share-move.ts';
import { areaScope } from './area-view.ts';
import { getDb } from './db/index.ts';
import {
	accounts,
	areaRoles,
	areas,
	findings,
	mappings,
	shareMoves,
	shareRights,
	sources,
	specialDecisions
} from './db/schema.ts';
import { latestScanId } from './mappings.ts';
import { getSetting, setSetting } from './settings.ts';

const SETTING = 'nas.move';

export async function loadNasSettings(): Promise<NasSettings> {
	const stored = await getSetting<Partial<NasSettings> | null>(SETTING, null);
	return { ...NAS_DEFAULTS, ...parseNasSettings(stored).settings };
}

/** Speichert die Angaben zur NAS; bei Fehlern wird nichts gespeichert. */
export async function saveNasSettings(
	input: Partial<Record<keyof NasSettings, unknown>>,
	accountId: string
) {
	const before = await loadNasSettings();
	const { settings, errors } = parseNasSettings(input);
	if (Object.keys(errors).length > 0) return { before, after: before, errors };
	await setSetting(SETTING, settings, accountId);
	return { before, after: settings, errors };
}

export interface MovePlanArea {
	id: string;
	name: string;
	folder: string;
	items: number;
	/** Die Gruppen des Bereichs im AD; die IT legt sie an, das Skript trägt sie am Ordner ein */
	groups: {
		name: string;
		right: 'read' | 'change';
		members: { displayName: string; sam: string }[];
	}[];
}

export interface MovePlan {
	area: { id: string; name: string; phase: string };
	settings: NasSettings;
	/** Pfade der Quellen auf der NAS, zum Gegenprüfen */
	sourcePaths: { name: string; path: string | null }[];
	areas: MovePlanArea[];
	/** Was vor dem Verschieben noch fehlt */
	problems: string[];
	/** Einträge, die das Skript nicht sicher schreiben kann */
	unsafe: string[];
	count: number;
	rightCount: number;
	script: string;
	token: string;
}

const readme = (area: string, people: string[], today: Date) =>
	[
		`Ablage außerhalb von Teams – Bereich „${area}“`,
		'',
		'Diese Dateien sind beim Umzug nach Microsoft Teams nicht mit umgezogen,',
		'weil sie sich dort schlecht benutzen lassen oder nur noch aufbewahrt werden.',
		'Das hat der Bereich in fileshift so entschieden.',
		'',
		`Verantwortlich: ${people.join(', ') || 'nicht eingetragen'}`,
		`Erstellt am: ${today.toLocaleDateString('de-DE')}`,
		`Bitte prüfen bis: ${new Date(today.getFullYear() + 1, today.getMonth(), today.getDate()).toLocaleDateString('de-DE')} – wird das hier noch gebraucht?`,
		''
	].join('\n');

/** Alles für die Seite eines Bereichs; null, wenn es den Bereich nicht gibt. */
export async function movePlan(areaId: string, today = new Date()): Promise<MovePlan | null> {
	const db = getDb();
	const areaRows = await db.select().from(areas).where(eq(areas.id, areaId)).limit(1);
	if (areaRows.length === 0) return null;
	const head = { id: areaRows[0].id, name: areaRows[0].name, phase: areaRows[0].phase };
	const settings = await loadNasSettings();
	const problems: string[] = [];
	const missing = missingNasSettings(settings);
	if (missing.length > 0) problems.push(`In den Einstellungen fehlt: ${missing.join(', ')}.`);

	const areaIds = areaRows.map((a) => a.id);
	const scanId = await latestScanId();
	const moveAreas: MoveArea[] = [];
	const planAreas: MovePlanArea[] = [];
	const unsafe: string[] = [];
	const usedSources = new Map<string, { name: string; path: string | null }>();
	const usedFolders = new Set<string>();
	const usedGroups = new Set<string>();

	if (areaIds.length > 0) {
		const [decisions, sourceRows, own, roleRows, rightRows] = await Promise.all([
			db
				.select()
				.from(specialDecisions)
				.where(
					and(inArray(specialDecisions.areaId, areaIds), eq(specialDecisions.decision, 'keep_nas'))
				),
			db.select().from(sources),
			db.select().from(mappings).where(inArray(mappings.areaId, areaIds)),
			db
				.select({
					areaId: areaRoles.areaId,
					accountId: areaRoles.accountId,
					displayName: accounts.displayName,
					sam: accounts.onPremSamAccountName
				})
				.from(areaRoles)
				.innerJoin(accounts, eq(accounts.id, areaRoles.accountId))
				.where(inArray(areaRoles.areaId, areaIds)),
			db
				.select({
					areaId: shareRights.areaId,
					accountId: shareRights.accountId,
					right: shareRights.right,
					displayName: accounts.displayName,
					sam: accounts.onPremSamAccountName
				})
				.from(shareRights)
				.innerJoin(accounts, eq(accounts.id, shareRights.accountId))
				.where(inArray(shareRights.areaId, areaIds))
		]);
		const sourceById = new Map(sourceRows.map((s) => [s.id, s]));
		const nasPath = (sourceId: string) => {
			const s = sourceById.get(sourceId)!;
			const path = nasPathOfUnc(settings.volume, s.uncPath);
			usedSources.set(s.id, { name: s.name, path });
			return path;
		};

		for (const area of areaRows) {
			const mine = decisions.filter((d) => d.areaId === area.id);
			// Ganze Ordner, die die IT der neuen Ablage zugeordnet hat
			const assigned = own.filter((m) => m.areaId === area.id && m.targetKind === 'nas');
			if (mine.length === 0 && assigned.length === 0) continue;
			if (area.releaseStatus !== 'released')
				problems.push(`Bereich „${area.name}“ ist noch nicht freigegeben.`);

			// Was verschoben wird: ganze alte Ordner und einzelne Dateien der gewählten Gruppen
			const entries: { sourceId: string; path: string }[] = assigned.map((m) => ({
				sourceId: m.sourceId,
				path: m.sourcePath
			}));
			for (const d of mine.filter((x) => x.groupKey.startsWith('old:'))) {
				const m = own.find((x) => x.id === d.groupKey.slice(4) && x.areaId === area.id);
				if (m && m.targetKind !== 'nas') entries.push({ sourceId: m.sourceId, path: m.sourcePath });
			}
			const rules = mine.map((d) => d.groupKey).filter((k) => SPECIAL_RULES[k]);
			if (scanId && rules.length > 0) {
				const found = await db
					.select({ sourceId: findings.sourceId, path: findings.path })
					.from(findings)
					.where(
						and(
							eq(findings.scanId, scanId),
							eq(findings.status, 'open'),
							inArray(findings.rule, rules),
							await areaScope(area.id)
						)
					)
					.orderBy(findings.path);
				const folders = [...entries];
				for (const f of found) {
					// Was in einem Ordner liegt, der ganz verschoben wird, nicht noch einmal nennen
					if (folders.some((o) => o.sourceId === f.sourceId && f.path.startsWith(`${o.path}/`)))
						continue;
					if (!entries.some((e) => e.sourceId === f.sourceId && e.path === f.path)) entries.push(f);
				}
			}

			// Was in einem Ordner liegt, der als Ganzes verschoben wird, steht nicht noch einmal in der Liste
			const top = entries.filter(
				(e) => !entries.some((o) => o.sourceId === e.sourceId && e.path.startsWith(`${o.path}/`))
			);

			let folderName = areaFolderName(area.name);
			for (let n = 2; usedFolders.has(folderName.toLowerCase()); n++)
				folderName = `${areaFolderName(area.name)} ${n}`;
			usedFolders.add(folderName.toLowerCase());
			const folder = `${settings.volume}/${settings.share}/${folderName}`;

			const items: MoveArea['items'] = [];
			for (const e of top) {
				const base = nasPath(e.sourceId);
				if (!isScriptSafePath(e.path)) {
					unsafe.push(e.path);
					continue;
				}
				if (!base) continue;
				// Ablage: /<Bereich>/<Name der Quelle>/<bisheriger Pfad>
				const sourceFolder = areaFolderName(sourceById.get(e.sourceId)!.name);
				items.push({ from: `${base}/${e.path}`, to: `${folder}/${sourceFolder}/${e.path}` });
			}

			// Rechte: Verantwortliche und Vertretung ändern, dazu die Wahl aus Schritt 4
			const rights = new Map<
				string,
				{ displayName: string; sam: string | null; right: 'read' | 'change' }
			>();
			for (const r of rightRows.filter((x) => x.areaId === area.id)) {
				if (r.right === 'read' || r.right === 'change')
					rights.set(r.accountId, { displayName: r.displayName, sam: r.sam, right: r.right });
			}
			const responsible = roleRows.filter((x) => x.areaId === area.id);
			for (const r of responsible)
				rights.set(r.accountId, { displayName: r.displayName, sam: r.sam, right: 'change' });
			// Zwei Gruppen je Bereich: eine für „ändern“, eine für „lesen“ (nur, wenn jemand nur lesen soll)
			const groups: MovePlanArea['groups'] = [];
			const acl: MoveArea['rights'] = [];
			const people = [...rights.values()].sort((a, b) =>
				a.displayName.localeCompare(b.displayName, 'de')
			);
			for (const p of people.filter((x) => !x.sam))
				problems.push(
					`„${p.displayName}“ (Bereich „${area.name}“) hat kein Konto im lokalen Verzeichnis und kann in keine Gruppe aufgenommen werden.`
				);
			for (const right of ['change', 'read'] as const) {
				const members = people
					.filter((x) => x.right === right && x.sam)
					.map((x) => ({ displayName: x.displayName, sam: x.sam! }));
				if (members.length === 0) continue;
				const name = groupName(settings.groupPattern, area.name, right);
				const principal = name ? aclAccount(settings.accountFormat, settings.domain, name) : null;
				if (!name) {
					problems.push(
						`Aus dem Namen des Bereichs „${area.name}“ lässt sich kein Gruppenname bilden.`
					);
				} else if (usedGroups.has(name.toLowerCase())) {
					problems.push(
						`Der Gruppenname „${name}“ ergibt sich für mehr als einen Bereich. Bitte einen der Bereiche umbenennen.`
					);
				} else {
					usedGroups.add(name.toLowerCase());
					groups.push({ name, right, members });
					if (principal) acl.push({ principal: `group:${principal}`, right });
				}
			}
			if (people.length === 0)
				problems.push(`Für den Bereich „${area.name}“ ist niemand mit Zugriff eingetragen.`);
			// Der Bereichsordner erbt nichts von oben: Verwaltung und weitere Konten stehen ausdrücklich da
			acl.push(...parseExtraEntries(settings.extraEntries).entries);

			moveAreas.push({
				name: area.name,
				folder,
				rights: acl,
				readme: readme(
					area.name,
					responsible.map((r) => r.displayName),
					today
				),
				items
			});
			planAreas.push({ id: area.id, name: area.name, folder, items: items.length, groups });
		}
	}
	for (const s of usedSources.values())
		if (!s.path && settings.volume)
			problems.push(`Der Pfad der Quelle „${s.name}“ auf der NAS lässt sich nicht bestimmen.`);
	if (unsafe.length > 0)
		problems.push(
			`${unsafe.length} Namen enthalten Zeichen, die das Skript nicht sicher schreiben kann. Sie müssen vorher umbenannt werden.`
		);

	// Kennung: ändert sich, sobald sich etwas am Inhalt ändert (das Datum der Liesmich-Datei zählt nicht mit)
	const token = createHash('sha256')
		.update(JSON.stringify(moveAreas.map((a) => ({ ...a, readme: '' }))))
		.digest('hex')
		.slice(0, 8);
	const built = buildMoveScript({ title: head.name, token, areas: moveAreas });
	return {
		area: head,
		settings,
		sourcePaths: [...usedSources.values()],
		areas: planAreas,
		problems,
		unsafe: unsafe.slice(0, 20),
		count: built.count,
		rightCount: built.rights,
		script: built.script,
		token
	};
}

export const scriptHash = (script: string) => createHash('sha256').update(script).digest('hex');

export async function moveState(areaId: string) {
	const [row] = await getDb()
		.select()
		.from(shareMoves)
		.where(eq(shareMoves.areaId, areaId))
		.limit(1);
	return row ?? null;
}

const toState = (row: Awaited<ReturnType<typeof moveState>>): MoveState => ({
	snapshotAt: row?.snapshotAt ?? null,
	token: row?.token ?? null,
	probeAt: row?.probeAt ?? null,
	runAt: row?.runAt ?? null,
	checkAt: row?.checkAt ?? null,
	doneAt: row?.doneAt ?? null
});

/** Plan, Stand und aktueller Schritt zusammen. */
export async function moveView(areaId: string) {
	const plan = await movePlan(areaId);
	if (!plan) return null;
	const row = await moveState(areaId);
	const state = toState(row);
	const step = currentMoveStep(state, { problems: plan.problems.length, token: plan.token });
	return {
		plan,
		state,
		step,
		// Das festgehaltene Skript gilt, sobald es eins gibt
		kept: row?.script
			? {
					token: row.token!,
					count: row.itemCount ?? 0,
					rights: row.rightCount ?? 0,
					hash: scriptHash(row.script),
					stale: !row.runAt && row.token !== plan.token
				}
			: null
	};
}

const upsert = async (
	areaId: string,
	values: Partial<typeof shareMoves.$inferInsert>,
	actor: string
) => {
	const set = { ...values, updatedBy: actor, updatedAt: new Date() };
	await getDb()
		.insert(shareMoves)
		.values({ areaId, ...set })
		.onConflictDoUpdate({ target: shareMoves.areaId, set });
};

export type MoveActionResult = { ok: true } | { ok: false; error: string };
const no = (error: string): MoveActionResult => ({ ok: false, error });

/** Schritt 2: Die IT bestätigt, dass die Gruppen im AD angelegt sind und es Schnappschüsse gibt. */
export async function confirmPrepared(areaId: string, actor: string): Promise<MoveActionResult> {
	const view = await moveView(areaId);
	if (!view) return no('Diesen Bereich gibt es nicht.');
	if (view.step !== 2) return no('Dieser Schritt ist gerade nicht dran.');
	await upsert(areaId, { snapshotAt: new Date() }, actor);
	return { ok: true };
}

/** Schritt 3: hält das Skript fest. Vor dem Verschieben darf es neu erzeugt werden. */
export async function keepScript(areaId: string, actor: string): Promise<MoveActionResult> {
	const view = await moveView(areaId);
	if (!view) return no('Diesen Bereich gibt es nicht.');
	if (view.state.runAt) return no('Es wurde schon verschoben; das Skript bleibt, wie es ist.');
	if (view.plan.problems.length > 0 || !view.state.snapshotAt)
		return no('Vorher müssen die Schritte 1 und 2 erledigt sein.');
	if (view.plan.count === 0) return no('In diesem Bereich gibt es nichts zu verschieben.');
	await upsert(
		areaId,
		{
			script: view.plan.script,
			token: view.plan.token,
			itemCount: view.plan.count,
			rightCount: view.plan.rightCount,
			probeAt: null
		},
		actor
	);
	return { ok: true };
}

const FIELD: Record<MoveMode, 'probeAt' | 'runAt' | 'checkAt'> = {
	probe: 'probeAt',
	run: 'runAt',
	check: 'checkAt'
};
const STEP_OF: Record<MoveMode, number> = { probe: 4, run: 5, check: 6 };

/**
 * Schritte 4 bis 6: Die IT trägt die Zeile „ERGEBNIS …“ aus der Ausgabe des Skripts ein.
 * Nur ein Ergebnis, das zum festgehaltenen Skript und zur Erwartung passt, schließt den Schritt ab.
 */
export async function submitResult(
	areaId: string,
	mode: MoveMode,
	text: string,
	actor: string
): Promise<MoveActionResult | { ok: false; error: string; problems: string[] }> {
	const view = await moveView(areaId);
	if (!view) return no('Diesen Bereich gibt es nicht.');
	if (view.step !== STEP_OF[mode] || !view.kept) return no('Dieser Schritt ist gerade nicht dran.');
	const result = parseResultLine(text);
	if (!result)
		return no('Darin steht keine Zeile „ERGEBNIS …“. Bitte die letzte Zeile der Ausgabe einfügen.');
	const problems = resultProblems(result, {
		mode,
		token: view.kept.token,
		count: view.kept.count,
		rights: view.kept.rights
	});
	if (problems.length > 0)
		return { ok: false, error: 'Das Ergebnis passt nicht zur Erwartung.', problems };
	await upsert(areaId, { [FIELD[mode]]: new Date() }, actor);
	return { ok: true };
}

/** Schritt 7: Abschluss. Die Rechte gelten damit als gesetzt. */
export async function finishMove(areaId: string, actor: string): Promise<MoveActionResult> {
	const view = await moveView(areaId);
	if (!view) return no('Diesen Bereich gibt es nicht.');
	if (view.step !== 7) return no('Dieser Schritt ist gerade nicht dran.');
	const now = new Date();
	await upsert(areaId, { doneAt: now }, actor);
	const ids = view.plan.areas.map((a) => a.id);
	if (ids.length > 0)
		await getDb()
			.update(shareRights)
			.set({ appliedAt: now })
			.where(inArray(shareRights.areaId, ids));
	return { ok: true };
}
