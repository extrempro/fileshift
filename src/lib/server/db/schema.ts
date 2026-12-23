/**
 * Datenbankschema (docs/spec.md, Abschnitt 15).
 *
 * Wird von der Anwendung und vom Worker genutzt. Der Worker läuft direkt mit
 * Node (Type Stripping), darum hier nur relative Importe mit Endung .ts und
 * keine TypeScript-Syntax, die erst übersetzt werden müsste (z. B. enum).
 */
import { sql } from 'drizzle-orm';
import {
	bigint,
	boolean,
	index,
	integer,
	jsonb,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Anmeldung, Sitzungen, Einstellungen, Verlauf, Aufträge
// ---------------------------------------------------------------------------

/** Personen, die sich angemeldet haben oder einem Bereich zugewiesen sind (Entra). */
export const accounts = pgTable(
	'account',
	{
		id: id(),
		/** Objekt-ID in Entra */
		entraId: uuid('entra_id').notNull(),
		userPrincipalName: text('user_principal_name').notNull(),
		displayName: text('display_name').notNull(),
		/** SID im lokalen AD (onPremisesSecurityIdentifier), null bei reinen Cloud-Konten */
		onPremSid: text('on_prem_sid'),
		onPremSamAccountName: text('on_prem_sam_account_name'),
		department: text('department'),
		enabled: boolean('enabled').notNull().default(true),
		lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		uniqueIndex('account_entra_id_idx').on(t.entraId),
		index('account_on_prem_sid_idx').on(t.onPremSid)
	]
);

/** Sitzungen. Im Cookie steht ein zufälliges Token, hier nur sein SHA-256. */
export const sessions = pgTable(
	'session',
	{
		id: text('id').primaryKey(),
		accountId: uuid('account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		/** App-Rollen aus dem ID-Token zum Zeitpunkt der Anmeldung */
		appRoles: text('app_roles')
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		createdAt: createdAt(),
		lastActiveAt: timestamp('last_active_at', { withTimezone: true }).notNull().defaultNow(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
	},
	(t) => [index('session_account_idx').on(t.accountId)]
);

export const settings = pgTable('setting', {
	key: text('key').primaryKey(),
	value: jsonb('value').notNull(),
	updatedAt: updatedAt(),
	updatedBy: uuid('updated_by').references(() => accounts.id, { onDelete: 'set null' })
});

/** Verlauf aller Änderungen: wer, wann, was, vorher/nachher. */
export const auditLog = pgTable(
	'audit_log',
	{
		id: id(),
		at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
		/** null bei Aktionen des Systems (Worker) */
		accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
		action: text('action').notNull(),
		objectType: text('object_type'),
		objectId: text('object_id'),
		before: jsonb('before'),
		after: jsonb('after')
	},
	(t) => [
		index('audit_log_at_idx').on(t.at),
		index('audit_log_object_idx').on(t.objectType, t.objectId)
	]
);

/** Warteschlange für Hintergrundaufträge des Workers. */
export const jobs = pgTable(
	'job',
	{
		id: id(),
		type: text('type').notNull(),
		payload: jsonb('payload').notNull().default({}),
		/** queued | running | done | failed */
		status: text('status').notNull().default('queued'),
		runAfter: timestamp('run_after', { withTimezone: true }).notNull().defaultNow(),
		attempts: integer('attempts').notNull().default(0),
		lockedAt: timestamp('locked_at', { withTimezone: true }),
		finishedAt: timestamp('finished_at', { withTimezone: true }),
		error: text('error'),
		createdAt: createdAt(),
		createdBy: uuid('created_by').references(() => accounts.id, { onDelete: 'set null' })
	},
	(t) => [index('job_queue_idx').on(t.status, t.runAfter)]
);

// ---------------------------------------------------------------------------
// Quellen und Scans
// ---------------------------------------------------------------------------

export const sources = pgTable('source', {
	id: id(),
	name: text('name').notNull(),
	/** UNC-Pfad aus Sicht des Migrations-Agenten, z. B. \\nas-a\abteilungen */
	uncPath: text('unc_path').notNull(),
	/** Einhängepunkt im Container, z. B. /mnt/quellen/abteilungen */
	containerPath: text('container_path').notNull(),
	/** Wie die Nutzer das Laufwerk im Explorer sehen, z. B. S:\ – für „Pfad kopieren“ in der Bereichsansicht */
	userPath: text('user_path'),
	active: boolean('active').notNull().default(true),
	createdAt: createdAt()
});

export const scans = pgTable('scan', {
	id: id(),
	startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
	finishedAt: timestamp('finished_at', { withTimezone: true }),
	/** running | done | failed */
	status: text('status').notNull().default('running'),
	/** Kennzahlen (Dateien, Größe, Funde je Stufe) */
	stats: jsonb('stats').notNull().default({}),
	error: text('error')
});

export const folders = pgTable(
	'folder',
	{
		id: id(),
		scanId: uuid('scan_id')
			.notNull()
			.references(() => scans.id, { onDelete: 'cascade' }),
		sourceId: uuid('source_id')
			.notNull()
			.references(() => sources.id, { onDelete: 'cascade' }),
		/** relativ zur Quelle, mit / getrennt */
		path: text('path').notNull(),
		inode: bigint('inode', { mode: 'bigint' }),
		depth: integer('depth').notNull(),
		filesDirect: integer('files_direct').notNull().default(0),
		filesTotal: integer('files_total').notNull().default(0),
		foldersTotal: integer('folders_total').notNull().default(0),
		bytesTotal: bigint('bytes_total', { mode: 'bigint' })
			.notNull()
			.default(sql`0`),
		lastModifiedAt: timestamp('last_modified_at', { withTimezone: true }),
		/** Länge des längsten Pfads unterhalb des Ordners (relativ zur Quelle), für die Pfadlänge im Mapping */
		maxPathLen: integer('max_path_len'),
		/** Berechtigungen, nur wo die Vererbung unterbrochen ist oder auf oberster Ebene */
		acl: jsonb('acl'),
		readable: boolean('readable').notNull().default(true)
	},
	(t) => [
		uniqueIndex('folder_scan_path_idx').on(t.scanId, t.sourceId, t.path),
		index('folder_inode_idx').on(t.sourceId, t.inode),
		// „alle Ordner unter diesem Ordner“ (Ordnerbaum, Rechte): siehe db/paths.ts
		index('folder_scan_pathc_idx').on(t.scanId, t.sourceId, sql`${t.path} collate "C"`),
		// Ordner mit gespeicherten Rechten (Vorschläge, Berechtigungen): nur ein kleiner Teil aller Ordner
		index('folder_acl_idx')
			.on(t.scanId, t.sourceId, t.depth)
			.where(sql`${t.acl} is not null`),
		// Ordner der oberen Ebenen (oberste Ebene des Baums, Zähler im Menü)
		index('folder_scan_depth_idx').on(t.scanId, t.depth)
	]
);

export const files = pgTable(
	'file',
	{
		id: id(),
		scanId: uuid('scan_id')
			.notNull()
			.references(() => scans.id, { onDelete: 'cascade' }),
		sourceId: uuid('source_id')
			.notNull()
			.references(() => sources.id, { onDelete: 'cascade' }),
		path: text('path').notNull(),
		inode: bigint('inode', { mode: 'bigint' }),
		bytes: bigint('bytes', { mode: 'bigint' }).notNull(),
		modifiedAt: timestamp('modified_at', { withTimezone: true })
	},
	(t) => [
		uniqueIndex('file_scan_path_idx').on(t.scanId, t.sourceId, t.path),
		index('file_inode_idx').on(t.sourceId, t.inode),
		// „alle Dateien unter diesem Ordner“: siehe db/paths.ts
		index('file_scan_pathc_idx').on(t.scanId, t.sourceId, sql`${t.path} collate "C"`)
	]
);

export const findings = pgTable(
	'finding',
	{
		id: id(),
		scanId: uuid('scan_id')
			.notNull()
			.references(() => scans.id, { onDelete: 'cascade' }),
		sourceId: uuid('source_id')
			.notNull()
			.references(() => sources.id, { onDelete: 'cascade' }),
		path: text('path').notNull(),
		rule: text('rule').notNull(),
		/** blocker | warning | excluded */
		severity: text('severity').notNull(),
		details: jsonb('details').notNull().default({}),
		areaId: uuid('area_id').references(() => areas.id, { onDelete: 'set null' }),
		/** open | fixed | exception */
		status: text('status').notNull().default('open'),
		exceptionReason: text('exception_reason'),
		exceptionBy: uuid('exception_by').references(() => accounts.id, { onDelete: 'set null' })
	},
	(t) => [
		index('finding_scan_idx').on(t.scanId, t.severity),
		index('finding_area_idx').on(t.areaId, t.status),
		// „alle Funde unter diesem Ordner“ (Bereiche, Ordnerbaum): siehe db/paths.ts
		index('finding_scan_path_idx').on(t.scanId, t.sourceId, sql`${t.path} collate "C"`),
		// Offene Blocker je Ordner (Ordnerbaum): klein, weil nur diese Zeilen darin stehen
		index('finding_open_blocker_idx')
			.on(t.scanId, t.sourceId, sql`${t.path} collate "C"`)
			.where(sql`${t.severity} = 'blocker' and ${t.status} = 'open'`),
		// Liste im Prüfbericht: Blocker zuerst, dann nach Quelle und Pfad
		index('finding_scan_order_idx').on(
			t.scanId,
			sql`(case ${t.severity} when 'blocker' then 0 when 'warning' then 1 else 2 end)`,
			t.sourceId,
			sql`${t.path} collate "C"`
		)
	]
);

/** AD-Konten und -Gruppen aus den Berechtigungen der NAS. */
export const principals = pgTable(
	'principal',
	{
		sid: text('sid').primaryKey(),
		name: text('name'),
		/** user | group | wellknown | local | unknown */
		kind: text('kind').notNull().default('unknown'),
		accountId: uuid('account_id').references(() => accounts.id, { onDelete: 'set null' }),
		/** Konto-IDs aller Mitglieder, auch verschachtelt (nur bei Gruppen) */
		members: text('members').array(),
		/** Mitglieder laut AD, zu denen es kein Entra-Konto gibt (nur bei Gruppen) */
		unmatchedMembers: integer('unmatched_members').notNull().default(0),
		resolvedAt: timestamp('resolved_at', { withTimezone: true })
	},
	(t) => [index('principal_account_idx').on(t.accountId)]
);

// ---------------------------------------------------------------------------
// Planung: Bereiche, Zuständigkeiten, Mapping
// ---------------------------------------------------------------------------

export const areas = pgTable('area', {
	id: id(),
	name: text('name').notNull(),
	shared: boolean('shared').notNull().default(false),
	/** open | released */
	releaseStatus: text('release_status').notNull().default('open'),
	/** Stand des Umzugs: preparation | quiet | cutover | done */
	phase: text('phase').notNull().default('preparation'),
	/** Tag des Umzugs */
	cutoverDate: timestamp('cutover_date', { withTimezone: true }),
	/** Seit wann der Stand „abgeschlossen“ ist; ab da laufen die sechs Monate bis zum Löschen der alten Ordner */
	doneAt: timestamp('done_at', { withTimezone: true }),
	/** Frist: Bis dahin sollen die Verantwortlichen freigegeben haben */
	dueDate: timestamp('due_date', { withTimezone: true }),
	/** Die zuerst gesetzte Frist; weicht sie von dueDate ab, wurde verlängert */
	dueFirst: timestamp('due_first', { withTimezone: true }),
	/** Grund der letzten Verlängerung */
	dueNote: text('due_note'),
	createdAt: createdAt(),
	updatedAt: updatedAt()
});

export const areaRoles = pgTable(
	'area_role',
	{
		areaId: uuid('area_id')
			.notNull()
			.references(() => areas.id, { onDelete: 'cascade' }),
		accountId: uuid('account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		/** owner (verantwortlich) | deputy (Vertretung) */
		role: text('role').notNull(),
		releasedAt: timestamp('released_at', { withTimezone: true }),
		invitedAt: timestamp('invited_at', { withTimezone: true })
	},
	(t) => [
		primaryKey({ columns: [t.areaId, t.accountId] }),
		index('area_role_account_idx').on(t.accountId)
	]
);

export const mappings = pgTable(
	'mapping',
	{
		id: id(),
		sourceId: uuid('source_id')
			.notNull()
			.references(() => sources.id, { onDelete: 'cascade' }),
		sourcePath: text('source_path').notNull(),
		sourceInode: bigint('source_inode', { mode: 'bigint' }),
		areaId: uuid('area_id').references(() => areas.id, { onDelete: 'set null' }),
		/** team | archive | nas */
		targetKind: text('target_kind').notNull().default('team'),
		teamName: text('team_name'),
		channelName: text('channel_name'),
		/** standard | private | shared */
		channelType: text('channel_type'),
		targetFolder: text('target_folder'),
		/** tatsächliche Site-URL nach der Anlage */
		targetSiteUrl: text('target_site_url'),
		/** draft | agreed | released | provisioned | migrated | done */
		status: text('status').notNull().default('draft'),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [uniqueIndex('mapping_source_path_idx').on(t.sourceId, t.sourcePath)]
);

/** Personen je Team bzw. Kanal (Abschnitt 9, Bereichsansicht Schritt 3). */
export const accessDecisions = pgTable(
	'access_decision',
	{
		id: id(),
		areaId: uuid('area_id')
			.notNull()
			.references(() => areas.id, { onDelete: 'cascade' }),
		/** Team oder Kanal, auf den sich die Entscheidung bezieht */
		space: text('space').notNull(),
		accountId: uuid('account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		/** owner | member */
		role: text('role').notNull().default('member'),
		/** pending | accept | reject */
		decision: text('decision').notNull().default('pending'),
		origin: jsonb('origin').notNull().default({}),
		decidedBy: uuid('decided_by').references(() => accounts.id, { onDelete: 'set null' }),
		decidedAt: timestamp('decided_at', { withTimezone: true })
	},
	(t) => [uniqueIndex('access_decision_idx').on(t.areaId, t.space, t.accountId)]
);

/** Entscheidungen zu Sonderfällen je Dateigruppe (Abschnitt 12). */
export const specialDecisions = pgTable(
	'special_decision',
	{
		id: id(),
		areaId: uuid('area_id')
			.notNull()
			.references(() => areas.id, { onDelete: 'cascade' }),
		groupKey: text('group_key').notNull(),
		/** pending | move | move_rework | keep_nas */
		decision: text('decision').notNull().default('pending'),
		note: text('note'),
		decidedBy: uuid('decided_by').references(() => accounts.id, { onDelete: 'set null' }),
		decidedAt: timestamp('decided_at', { withTimezone: true })
	},
	(t) => [uniqueIndex('special_decision_idx').on(t.areaId, t.groupKey)]
);

/** Rechte auf der Sonderdaten-Freigabe je Bereich und Person. */
export const shareRights = pgTable(
	'share_right',
	{
		areaId: uuid('area_id')
			.notNull()
			.references(() => areas.id, { onDelete: 'cascade' }),
		accountId: uuid('account_id')
			.notNull()
			.references(() => accounts.id, { onDelete: 'cascade' }),
		/** read | change | none */
		right: text('right').notNull(),
		appliedAt: timestamp('applied_at', { withTimezone: true })
	},
	(t) => [primaryKey({ columns: [t.areaId, t.accountId] })]
);

/** Rückfragen und Änderungswünsche der Bereiche an die IT. */
export const requests = pgTable(
	'request',
	{
		id: id(),
		areaId: uuid('area_id')
			.notNull()
			.references(() => areas.id, { onDelete: 'cascade' }),
		/** change | help | access */
		kind: text('kind').notNull(),
		reference: text('reference'),
		text: text('text').notNull(),
		/** open | answered | closed */
		status: text('status').notNull().default('open'),
		answer: text('answer'),
		answeredBy: uuid('answered_by').references(() => accounts.id, { onDelete: 'set null' }),
		answeredAt: timestamp('answered_at', { withTimezone: true }),
		createdBy: uuid('created_by').references(() => accounts.id, { onDelete: 'set null' }),
		createdAt: createdAt()
	},
	(t) => [index('request_status_idx').on(t.status), index('request_area_idx').on(t.areaId)]
);

/** Importierte Berichte und Fehler aus Migration Manager. */
/** Fehler einzelner Dateien aus den Berichten von Migration Manager. */
export const migrationReports = pgTable(
	'migration_report',
	{
		id: id(),
		mappingId: uuid('mapping_id').references(() => mappings.id, { onDelete: 'cascade' }),
		importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
		path: text('path'),
		/** transient | permanent | unknown */
		result: text('result').notNull(),
		message: text('message'),
		category: text('category'),
		errorCode: text('error_code')
	},
	(t) => [index('migration_report_mapping_idx').on(t.mappingId)]
);

/** Stand je Aufgabe (zugeordnetem Ordner) aus der Zusammenfassung von Migration Manager. */
export const migrationTasks = pgTable(
	'migration_task',
	{
		id: id(),
		mappingId: uuid('mapping_id')
			.notNull()
			.references(() => mappings.id, { onDelete: 'cascade' }),
		/** success | failure | in progress | not started */
		status: text('status').notNull(),
		toMigrate: integer('to_migrate'),
		migrated: integer('migrated'),
		notMigrated: integer('not_migrated'),
		migratedBytes: bigint('migrated_bytes', { mode: 'bigint' }),
		failureReason: text('failure_reason'),
		importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
		importedBy: uuid('imported_by').references(() => accounts.id, { onDelete: 'set null' })
	},
	(t) => [uniqueIndex('migration_task_mapping_idx').on(t.mappingId)]
);

/**
 * Nicht Umgezogenes einer Aufgabe, das die IT-Verwaltung bewusst hinnimmt (mit Grund). Gilt,
 * solange der jüngste Bericht nicht mehr als `notMigrated` Dateien als nicht umgezogen meldet.
 */
export const migrationAcceptances = pgTable('migration_acceptance', {
	mappingId: uuid('mapping_id')
		.primaryKey()
		.references(() => mappings.id, { onDelete: 'cascade' }),
	notMigrated: integer('not_migrated').notNull(),
	reason: text('reason').notNull(),
	acceptedBy: uuid('accepted_by').references(() => accounts.id, { onDelete: 'set null' }),
	acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull().defaultNow()
});

/**
 * Sammelordner (z. B. „Abteilungen“): werden nicht selbst zugeordnet.
 * Vorschläge und „nicht zugeordnet“ gelten für ihre Unterordner.
 */
export const splitFolders = pgTable(
	'split_folder',
	{
		sourceId: uuid('source_id')
			.notNull()
			.references(() => sources.id, { onDelete: 'cascade' }),
		path: text('path').notNull(),
		createdAt: createdAt()
	},
	(t) => [primaryKey({ columns: [t.sourceId, t.path] })]
);

/** Von fileshift angelegte Teams (docs/spec.md, Abschnitt 10). */
export const provisionedTeams = pgTable(
	'provisioned_team',
	{
		id: id(),
		name: text('name').notNull(),
		/** Name in Kleinbuchstaben, zum Wiederfinden */
		nameKey: text('name_key').notNull(),
		/** team | archive (Gruppe mit Site, ohne Team) */
		kind: text('kind').notNull().default('team'),
		/** ID der Gruppe bzw. des Teams in Microsoft 365 */
		groupId: text('group_id').notNull(),
		/** creating (wird in Microsoft 365 eingerichtet) | created | ready */
		status: text('status').notNull().default('creating'),
		/**
		 * Vorhandenes Team, das fileshift nur übernommen hat: Besitzer, Mitglieder und Kanäle fasst
		 * fileshift dort nicht an, und am Ziel wird nur innerhalb der Zielordner entfernt.
		 */
		adopted: boolean('adopted').notNull().default(false),
		/** Konto-IDs der schon eingetragenen Besitzer */
		ownersAdded: text('owners_added')
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		/** Am Stichtag freigeschaltete Mitglieder: „<Raum>|<Konto-ID>“ */
		membersAdded: text('members_added')
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		/** Letzter Fehler; leer, wenn der letzte Lauf durchlief */
		error: text('error'),
		createdBy: uuid('created_by').references(() => accounts.id, { onDelete: 'set null' }),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [uniqueIndex('provisioned_team_name_idx').on(t.nameKey)]
);

/** Kanäle der angelegten Teams mit der Adresse ihres Dateiordners. */
export const provisionedChannels = pgTable(
	'provisioned_channel',
	{
		id: id(),
		teamId: uuid('team_id')
			.notNull()
			.references(() => provisionedTeams.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		nameKey: text('name_key').notNull(),
		/** standard | private | shared | library (Bibliothek eines Archivs) */
		type: text('type').notNull(),
		/** Der Kanal, den jedes Team von Anfang an hat („Allgemein“), bzw. die Bibliothek des Archivs */
		isPrimary: boolean('is_primary').notNull().default(false),
		/** ID in Microsoft 365; null, solange ein geteilter Kanal noch eingerichtet wird */
		channelId: text('channel_id'),
		/** Adresse des Dateiordners in SharePoint */
		folderUrl: text('folder_url'),
		createdAt: createdAt()
	},
	(t) => [uniqueIndex('provisioned_channel_idx').on(t.teamId, t.nameKey)]
);

/**
 * Verschieben in die neue Ablage außerhalb von Teams, je Bereich: Die IT führt ein Skript
 * auf der NAS aus, fileshift führt durch die Schritte und hält das Skript fest.
 */
export const shareMoves = pgTable('share_move', {
	areaId: uuid('area_id')
		.primaryKey()
		.references(() => areas.id, { onDelete: 'cascade' }),
	snapshotAt: timestamp('snapshot_at', { withTimezone: true }),
	/** Das festgehaltene Skript mit Kennung, Zahl der Einträge und der Rechte */
	script: text('script'),
	token: text('token'),
	itemCount: integer('item_count'),
	rightCount: integer('right_count'),
	probeAt: timestamp('probe_at', { withTimezone: true }),
	runAt: timestamp('run_at', { withTimezone: true }),
	checkAt: timestamp('check_at', { withTimezone: true }),
	doneAt: timestamp('done_at', { withTimezone: true }),
	updatedBy: uuid('updated_by').references(() => accounts.id, { onDelete: 'set null' }),
	updatedAt: updatedAt()
});

/**
 * Schreibschutz der alten Ordner eines Bereichs am Tag des Umzugs: das festgehaltene Skript
 * und was die IT-Verwaltung als Ergebnis eingetragen hat. fileshift führt nichts auf der NAS aus.
 */
export const writeLocks = pgTable('write_lock', {
	areaId: uuid('area_id')
		.primaryKey()
		.references(() => areas.id, { onDelete: 'cascade' }),
	script: text('script'),
	token: text('token'),
	folderCount: integer('folder_count'),
	probeAt: timestamp('probe_at', { withTimezone: true }),
	lockedAt: timestamp('locked_at', { withTimezone: true }),
	checkedAt: timestamp('checked_at', { withTimezone: true }),
	/** Zuletzt aufgehoben; danach beginnt die Seite wieder vorn */
	unlockedAt: timestamp('unlocked_at', { withTimezone: true }),
	/** Löschen der alten Ordner sechs Monate nach „abgeschlossen“: festgehaltenes Skript und Stand */
	purgeScript: text('purge_script'),
	purgeToken: text('purge_token'),
	purgeProbeAt: timestamp('purge_probe_at', { withTimezone: true }),
	purgedAt: timestamp('purged_at', { withTimezone: true }),
	purgeCheckedAt: timestamp('purge_checked_at', { withTimezone: true }),
	updatedBy: uuid('updated_by').references(() => accounts.id, { onDelete: 'set null' }),
	updatedAt: updatedAt()
});

/**
 * Gegenprobe je importiertem Bericht von Migration Manager: passt das, was dort als Aufgaben
 * angelegt ist, zur erwarteten Liste des Bereichs? Ergebnis siehe ReportCheck in
 * src/lib/report-check.ts.
 */
export const reportChecks = pgTable(
	'report_check',
	{
		id: id(),
		areaId: uuid('area_id')
			.notNull()
			.references(() => areas.id, { onDelete: 'cascade' }),
		result: jsonb('result').notNull(),
		clean: boolean('clean').notNull(),
		/** Aufgaben im Bericht */
		tasks: integer('tasks').notNull(),
		createdBy: uuid('created_by').references(() => accounts.id, { onDelete: 'set null' }),
		createdAt: createdAt()
	},
	(t) => [index('report_check_area_idx').on(t.areaId, t.createdAt)]
);

/**
 * Aufgaben der Umzugs-Checkliste, die außerhalb von fileshift passieren (Läufe in Migration
 * Manager, Nacharbeit): Die IT bestätigt sie; fileshift merkt sich wer und wann.
 */
export const moveConfirmations = pgTable(
	'move_confirmation',
	{
		areaId: uuid('area_id')
			.notNull()
			.references(() => areas.id, { onDelete: 'cascade' }),
		/** Schlüssel der Aufgabe, siehe CONFIRM_KEYS in src/lib/move-checklist.ts */
		task: text('task').notNull(),
		confirmedBy: uuid('confirmed_by').references(() => accounts.id, { onDelete: 'set null' }),
		confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [primaryKey({ columns: [t.areaId, t.task] })]
);

/**
 * Dateiliste eines Bereichs beim ersten Export (docs/spec.md, „Ruhephasen-Verstöße und
 * Bereinigung“): Was danach in der Quelle fehlt, wurde gelöscht, umbenannt oder verschoben und
 * liegt am Ziel noch in der alten Form. Nur Pfade und Inodes, keine Inhalte und keine Personen.
 */
export const copyBaselines = pgTable('copy_baseline', {
	areaId: uuid('area_id')
		.primaryKey()
		.references(() => areas.id, { onDelete: 'cascade' }),
	scanId: uuid('scan_id').references(() => scans.id, { onDelete: 'set null' }),
	/** Ende des Scans, auf dem die Liste beruht */
	scannedAt: timestamp('scanned_at', { withTimezone: true }),
	/** Jüngster Scan, mit dem die Liste ergänzt wurde (bei jedem weiteren Export und von Hand) */
	lastScanId: uuid('last_scan_id').references(() => scans.id, { onDelete: 'set null' }),
	lastScannedAt: timestamp('last_scanned_at', { withTimezone: true }),
	entries: integer('entries').notNull().default(0),
	createdAt: createdAt()
});

export const baselineEntries = pgTable(
	'baseline_entry',
	{
		areaId: uuid('area_id')
			.notNull()
			.references(() => areas.id, { onDelete: 'cascade' }),
		sourceId: uuid('source_id')
			.notNull()
			.references(() => sources.id, { onDelete: 'cascade' }),
		path: text('path').notNull(),
		isFolder: boolean('is_folder').notNull(),
		inode: bigint('inode', { mode: 'bigint' })
	},
	(t) => [
		uniqueIndex('baseline_entry_path_idx').on(t.areaId, t.sourceId, t.path),
		index('baseline_entry_inode_idx').on(t.areaId, t.sourceId, t.inode)
	]
);

/**
 * Was beim Export für Migration Manager in der Datei stand, je Bereich: die vollständige Liste
 * und der Scan, auf dem sie beruht. Damit vergleicht fileshift am Tag des Umzugs, was sich seit
 * dem Export geändert hat. kind: full (ganze Liste) | delta (Zusatzliste; rows ist dann trotzdem
 * der ganze Stand danach).
 */
export const exportSnapshots = pgTable(
	'export_snapshot',
	{
		id: id(),
		areaId: uuid('area_id')
			.notNull()
			.references(() => areas.id, { onDelete: 'cascade' }),
		scanId: uuid('scan_id').references(() => scans.id, { onDelete: 'set null' }),
		kind: text('kind').notNull(),
		rows: jsonb('rows').notNull(),
		createdBy: uuid('created_by').references(() => accounts.id, { onDelete: 'set null' }),
		createdAt: createdAt()
	},
	(t) => [index('export_snapshot_area_idx').on(t.areaId, t.createdAt)]
);

/**
 * Tagesstand für den Verlauf in der Statistik: je Tag eine Zeile mit Summen über das ganze
 * Projekt. Keine Angaben zu Personen.
 */
export const statSnapshots = pgTable('stat_snapshot', {
	/** Tag als JJJJ-MM-TT (UTC) */
	day: text('day').primaryKey(),
	bytesTotal: bigint('bytes_total', { mode: 'bigint' }).notNull(),
	bytesAssigned: bigint('bytes_assigned', { mode: 'bigint' }).notNull(),
	bytesDone: bigint('bytes_done', { mode: 'bigint' }).notNull(),
	areas: integer('areas').notNull(),
	areasDone: integer('areas_done').notNull(),
	blockersOpen: integer('blockers_open').notNull(),
	updatedAt: updatedAt()
});
