/** Pfadbedingungen, die den Index nutzen: gleiche Treffer wie die alte Schreibweise mit left(). */
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeTestDb, resetTestDb, testDbUrl } from './test-db.ts';

describe.skipIf(!testDbUrl)('Pfadbedingungen', () => {
	const ids: Record<string, string> = {};
	const paths = [
		'Finanzen',
		'Finanzen/a.docx',
		'Finanzen/Alt/b.docx',
		'Finanzen/Alt',
		'Finanzen/Altbau/c.docx',
		'Finanzen-Alt/d.docx',
		'Finanzen0/e.docx',
		'Finanzen/Ärger/f.docx',
		'finanzen/g.docx',
		'Marketing/h.docx'
	];

	beforeAll(async () => {
		await resetTestDb();
		const { getDb } = await import('./index.ts');
		const s = await import('./schema.ts');
		const db = getDb();
		const [src] = await db
			.insert(s.sources)
			.values({ name: 'Abteilungen', uncPath: '\\\\nas-a\\abt', containerPath: '/mnt/quellen/abt' })
			.returning();
		const [other] = await db
			.insert(s.sources)
			.values({ name: 'Transfer', uncPath: '\\\\nas-a\\tr', containerPath: '/mnt/quellen/tr' })
			.returning();
		ids.src = src.id;
		ids.other = other.id;
		const [scan] = await db.insert(s.scans).values({ status: 'done' }).returning();
		ids.scan = scan.id;
		const f = (sourceId: string, path: string) => ({
			scanId: scan.id,
			sourceId,
			path,
			rule: 'invalid_char',
			severity: 'blocker'
		});
		await db
			.insert(s.findings)
			.values([...paths.map((p) => f(src.id, p)), f(other.id, 'Finanzen/fremd.docx')]);
		const [fin] = await db.insert(s.areas).values({ name: 'Finanzen' }).returning();
		const [arch] = await db.insert(s.areas).values({ name: 'Archiv' }).returning();
		const [leer] = await db.insert(s.areas).values({ name: 'Leer' }).returning();
		ids.fin = fin.id;
		ids.arch = arch.id;
		ids.leer = leer.id;
		const m = (sourcePath: string, areaId: string, targetKind = 'team') => ({
			sourceId: src.id,
			sourcePath,
			areaId,
			targetKind,
			teamName: 'T',
			channelName: '',
			channelType: 'standard',
			targetFolder: ''
		});
		await db
			.insert(s.mappings)
			.values([
				m('Finanzen', fin.id),
				m('Finanzen/Alt', arch.id, 'archive'),
				m('Marketing', leer.id, 'nas')
			]);
	});

	afterAll(closeTestDb);

	const found = async (where: ReturnType<typeof sql>) => {
		const { getDb } = await import('./index.ts');
		const { findings } = await import('./schema.ts');
		const rows = await getDb()
			.select({ path: findings.path })
			.from(findings)
			.where(and(eq(findings.scanId, ids.scan), eq(findings.sourceId, ids.src), where));
		return rows.map((r) => r.path).sort();
	};

	it('within: der Ordner selbst und alles darunter, keine Nachbarn mit ähnlichem Namen', async () => {
		const { within } = await import('./paths.ts');
		expect(await found(within('finding', 'Finanzen'))).toEqual(
			[
				'Finanzen',
				'Finanzen/a.docx',
				'Finanzen/Alt',
				'Finanzen/Alt/b.docx',
				'Finanzen/Altbau/c.docx',
				'Finanzen/Ärger/f.docx'
			].sort()
		);
		expect(await found(within('finding', 'Finanzen/Alt'))).toEqual([
			'Finanzen/Alt',
			'Finanzen/Alt/b.docx'
		]);
		// dieselben Treffer wie die alte Schreibweise
		for (const root of ['Finanzen', 'Finanzen/Alt', 'Marketing', 'Gibt es nicht']) {
			const old = sql`("finding"."path" = ${root} or left("finding"."path", ${root.length + 1}) = ${root + '/'})`;
			expect(await found(within('finding', root)), root).toEqual(await found(old));
		}
	});

	it('startsWith: alles mit diesem Anfang', async () => {
		const { startsWith } = await import('./paths.ts');
		expect(await found(startsWith('finding', 'Finanzen/Alt'))).toEqual([
			'Finanzen/Alt',
			'Finanzen/Alt/b.docx',
			'Finanzen/Altbau/c.docx'
		]);
		expect(await found(startsWith('finding', ''))).toHaveLength(paths.length);
		expect(await found(startsWith('finding', 'Finanzen/Ä'))).toEqual(['Finanzen/Ärger/f.docx']);
	});

	it('Funde eines Bereichs: ohne tiefere Zeilen anderer Bereiche und ohne die neue Ablage', async () => {
		const { areaScope } = await import('../area-view.ts');
		const { getDb } = await import('./index.ts');
		const { findings } = await import('./schema.ts');
		const of = async (areaId: string) =>
			(
				await getDb()
					.select({ path: findings.path })
					.from(findings)
					.where(and(eq(findings.scanId, ids.scan), await areaScope(areaId)))
			)
				.map((r) => r.path)
				.sort();
		// nicht dabei: Finanzen/Alt (eigene Zeile), Nachbarordner, die andere Quelle
		expect(await of(ids.fin)).toEqual(
			['Finanzen', 'Finanzen/a.docx', 'Finanzen/Altbau/c.docx', 'Finanzen/Ärger/f.docx'].sort()
		);
		expect(await of(ids.arch)).toEqual(['Finanzen/Alt', 'Finanzen/Alt/b.docx']);
		// nur eine Zeile für die neue Ablage: nichts zieht um
		expect(await of(ids.leer)).toEqual([]);
	});
});
