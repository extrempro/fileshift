/** Eintrag im Verlauf (docs/spec.md, Abschnitt 14). */
import { getDb } from './db/index.ts';
import { auditLog } from './db/schema.ts';

export interface AuditEntry {
	accountId: string | null;
	action: string;
	objectType?: string;
	objectId?: string;
	before?: unknown;
	after?: unknown;
}

export async function audit(entry: AuditEntry): Promise<void> {
	await getDb()
		.insert(auditLog)
		.values({
			accountId: entry.accountId,
			action: entry.action,
			objectType: entry.objectType ?? null,
			objectId: entry.objectId ?? null,
			before: entry.before ?? null,
			after: entry.after ?? null
		});
}
