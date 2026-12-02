/**
 * Excel-Arbeitsmappen auf Verknüpfungen zu Laufwerks- oder UNC-Pfaden prüfen
 * (docs/spec.md, Abschnitt 7). Solche Verknüpfungen werden bei der Migration
 * nicht umgeschrieben und zeigen danach ins Leere.
 *
 * Gelesen werden nur die kleinen Verweis-Dateien im Inneren der Arbeitsmappe
 * (xl/externalLinks/_rels/*.rels), nie die Tabelleninhalte. Dafür reicht ein
 * kleiner ZIP-Leser; eine zusätzliche Bibliothek ist nicht nötig.
 */
import { open, type FileHandle } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { sql } from 'drizzle-orm';
import { getDb } from '../db/index.ts';
import { findings } from '../db/schema.ts';

const MAX_TAIL = 65_557; // Endeintrag (22 Bytes) plus längster Kommentar
const MAX_DIRECTORY = 8 * 1024 * 1024;
const MAX_ENTRY = 1024 * 1024;
const MAX_INFLATED = 4 * 1024 * 1024;

async function readAt(fh: FileHandle, position: number, length: number): Promise<Buffer> {
	const buf = Buffer.alloc(length);
	const { bytesRead } = await fh.read(buf, 0, length, position);
	return buf.subarray(0, bytesRead);
}

/**
 * Liest die gewünschten Einträge einer ZIP-Datei. Gibt null zurück, wenn die
 * Datei kein (unterstütztes) ZIP ist, z. B. eine kennwortgeschützte Arbeitsmappe.
 */
export async function readZipEntries(
	path: string,
	wanted: (name: string) => boolean
): Promise<Map<string, Buffer> | null> {
	const fh = await open(path, 'r');
	try {
		const { size } = await fh.stat();
		if (size < 22) return null;
		const tailLength = Math.min(size, MAX_TAIL);
		const tail = await readAt(fh, size - tailLength, tailLength);
		let eocd = -1;
		for (let i = tail.length - 22; i >= 0; i--) {
			if (tail.readUInt32LE(i) === 0x06054b50) {
				eocd = i;
				break;
			}
		}
		if (eocd < 0) return null;
		const entries = tail.readUInt16LE(eocd + 10);
		const dirSize = tail.readUInt32LE(eocd + 12);
		const dirOffset = tail.readUInt32LE(eocd + 16);
		// ZIP64 und übergroße Verzeichnisse werden nicht unterstützt
		if (entries === 0xffff || dirOffset === 0xffffffff || dirSize > MAX_DIRECTORY) return null;
		const dir = await readAt(fh, dirOffset, dirSize);

		const out = new Map<string, Buffer>();
		let pos = 0;
		for (let n = 0; n < entries && pos + 46 <= dir.length; n++) {
			if (dir.readUInt32LE(pos) !== 0x02014b50) break;
			const method = dir.readUInt16LE(pos + 10);
			const compressed = dir.readUInt32LE(pos + 20);
			const nameLength = dir.readUInt16LE(pos + 28);
			const extraLength = dir.readUInt16LE(pos + 30);
			const commentLength = dir.readUInt16LE(pos + 32);
			const localOffset = dir.readUInt32LE(pos + 42);
			const name = dir.toString('utf8', pos + 46, pos + 46 + nameLength);
			pos += 46 + nameLength + extraLength + commentLength;
			if (!wanted(name) || compressed > MAX_ENTRY || (method !== 0 && method !== 8)) continue;
			const local = await readAt(fh, localOffset, 30);
			if (local.length < 30 || local.readUInt32LE(0) !== 0x04034b50) continue;
			const dataStart = localOffset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
			const data = await readAt(fh, dataStart, compressed);
			out.set(name, method === 0 ? data : inflateRawSync(data, { maxOutputLength: MAX_INFLATED }));
		}
		return out;
	} finally {
		await fh.close();
	}
}

function decodeXml(value: string): string {
	return value
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&amp;/g, '&');
}

/** Ziele externer Verknüpfungen aus einer .rels-Datei. */
export function externalTargets(xml: string): string[] {
	const out: string[] = [];
	for (const tag of xml.match(/<Relationship\b[^>]*>/g) ?? []) {
		if (!/TargetMode\s*=\s*"External"/i.test(tag)) continue;
		const target = /\bTarget\s*=\s*"([^"]*)"/.exec(tag)?.[1];
		if (target) out.push(decodeXml(target));
	}
	return out;
}

/** Zeigt das Ziel auf ein Laufwerk (X:\…) oder einen UNC-Pfad (\\server\…)? */
export function isDrivePath(target: string): boolean {
	let t = target;
	try {
		t = decodeURIComponent(target);
	} catch {
		// ungültige %-Folge: unverändert prüfen
	}
	t = t.replace(/^file:\/{2,3}/i, '');
	return /^[\\/]{2}[^\\/]/.test(t) || /^[a-z]:[\\/]/i.test(t);
}

/** Verknüpfungen einer Arbeitsmappe auf Laufwerks- oder UNC-Pfade. */
export async function excelDriveLinks(path: string): Promise<string[]> {
	const entries = await readZipEntries(path, (name) =>
		/^xl\/externalLinks\/_rels\/[^/]+\.rels$/i.test(name)
	);
	if (!entries) return [];
	const targets = new Set<string>();
	for (const data of entries.values()) {
		for (const t of externalTargets(data.toString('utf8'))) if (isDrivePath(t)) targets.add(t);
	}
	return [...targets];
}

export interface ExcelStats {
	checked: number;
	withLinks: number;
	carriedOver: number;
	errors: number;
}

const EXCEL = '\\.(xlsx|xlsm|xlsb|xltx|xltm)$';

/**
 * Prüft die Arbeitsmappen eines Scans. Dateien, die seit dem vorherigen Scan
 * unverändert sind, werden nicht erneut geöffnet; ihr Fund wird übernommen.
 */
export async function checkExcelLinks(
	scanId: string,
	prevId: string | null,
	containerPaths: Map<string, string>,
	touch: () => Promise<void> = async () => {},
	onProgress: (done: number, total: number) => Promise<void> = async () => {}
): Promise<ExcelStats> {
	const db = getDb();
	const stats: ExcelStats = { checked: 0, withLinks: 0, carriedOver: 0, errors: 0 };
	const unchanged = (alias: 'c') =>
		sql`exists (select 1 from file p where p.scan_id = ${prevId} and p.source_id = ${sql.raw(alias)}.source_id
			and p.path = ${sql.raw(alias)}.path and p.bytes = ${sql.raw(alias)}.bytes
			and p.modified_at is not distinct from ${sql.raw(alias)}.modified_at)`;

	if (prevId) {
		const carried = await db.execute(sql`
			insert into finding (scan_id, source_id, path, rule, severity, details)
			select ${scanId}, f.source_id, f.path, f.rule, f.severity, f.details
			from finding f join file c on c.scan_id = ${scanId} and c.source_id = f.source_id and c.path = f.path
			where f.scan_id = ${prevId} and f.rule = 'excel_links' and ${unchanged('c')}
			returning id`);
		stats.carriedOver = carried.length;
	}

	const candidates = (await db.execute(sql`
		select c.source_id, c.path from file c
		where c.scan_id = ${scanId} and c.path ~* ${EXCEL}
		${prevId ? sql`and not ${unchanged('c')}` : sql``}
		order by c.path`)) as unknown as { source_id: string; path: string }[];

	let next = 0;
	await onProgress(0, candidates.length);
	const worker = async () => {
		while (next < candidates.length) {
			const file = candidates[next++];
			const root = containerPaths.get(file.source_id);
			if (!root) continue;
			stats.checked++;
			try {
				const targets = await excelDriveLinks(`${root}/${file.path}`);
				if (targets.length > 0) {
					stats.withLinks++;
					await db.insert(findings).values({
						scanId,
						sourceId: file.source_id,
						path: file.path,
						rule: 'excel_links',
						severity: 'warning',
						details: {
							links: targets.length,
							targets: targets.slice(0, 5).map((t) => t.slice(0, 400))
						}
					});
				}
			} catch {
				stats.errors++; // gesperrt, nicht lesbar oder beschädigt
			}
			await touch();
			await onProgress(stats.checked, candidates.length);
		}
	};
	await Promise.all([worker(), worker(), worker(), worker()]);
	return stats;
}
