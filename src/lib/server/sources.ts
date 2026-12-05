/** Quellen (Freigaben der NAS) verwalten. */
import { eq } from 'drizzle-orm';
import { validateUserPath } from '../path-display.ts';
import { getDb } from './db/index.ts';
import { sources } from './db/schema.ts';

/** Nur unterhalb dieses Ordners dürfen Quellen liegen (Einhängepunkte der Freigaben). */
export function sourcesRoot(env: NodeJS.ProcessEnv = process.env): string {
	return (env.SOURCES_ROOT?.trim() || '/mnt/quellen').replace(/\/+$/, '');
}

export interface SourceInput {
	name: string;
	uncPath: string;
	containerPath: string;
}

/** Prüft die Eingaben; gibt Fehlermeldungen je Feld zurück. */
export function validateSource(input: SourceInput, root = sourcesRoot()): Record<string, string> {
	const errors: Record<string, string> = {};
	if (!input.name || input.name.length > 80)
		errors.name = 'Bitte einen Namen mit höchstens 80 Zeichen angeben.';
	if (!/^\\\\[^\\/]+\\[^\\/]+(\\[^\\/]+)*$/.test(input.uncPath) || input.uncPath.length > 400) {
		errors.uncPath = 'Bitte einen UNC-Pfad in der Form \\\\server\\freigabe angeben.';
	}
	const p = input.containerPath;
	const segments = p.split('/');
	if (
		!p.startsWith(`${root}/`) ||
		p.length > 400 ||
		p.endsWith('/') ||
		segments.some((s, i) => i > 0 && (s === '' || s === '.' || s === '..'))
	) {
		errors.containerPath = `Der Pfad im Container muss unter ${root}/ liegen.`;
	}
	return errors;
}

export function listSources() {
	return getDb().select().from(sources).orderBy(sources.name);
}

export async function createSource(input: SourceInput) {
	const [row] = await getDb().insert(sources).values(input).returning();
	return row;
}

export async function setSourceActive(id: string, active: boolean) {
	const [row] = await getDb().update(sources).set({ active }).where(eq(sources.id, id)).returning();
	return row ?? null;
}

/**
 * Setzt, wie die Nutzer das Laufwerk im Explorer sehen (leer: keine Angabe). Gibt die
 * Fehlermeldung zurück oder den Stand vorher und nachher.
 */
export async function setSourceUserPath(
	id: string,
	value: string
): Promise<{ error: string } | { before: string | null; after: string | null } | null> {
	const clean = value.trim();
	const problem = validateUserPath(clean);
	if (problem) return { error: problem };
	const db = getDb();
	const [row] = await db.select().from(sources).where(eq(sources.id, id)).limit(1);
	if (!row) return null;
	const after = clean === '' ? null : clean;
	await db.update(sources).set({ userPath: after }).where(eq(sources.id, id));
	return { before: row.userPath, after };
}
