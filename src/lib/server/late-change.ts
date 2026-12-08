/**
 * Änderungen, die ab der Ruhephase die Freigabe eines Bereichs aufheben oder verschieben
 * (Verantwortliche ablösen oder entfernen, Ziel oder Bereich einer Zeile ändern, neue Zeile):
 * Die IT-Verwaltung gibt dafür einen Grund an, der im Verlauf steht. Davor ist es gewöhnliche
 * Abstimmung und braucht keinen Grund.
 */
import { and, inArray, ne } from 'drizzle-orm';
import { MAX_SKIP_REASON, validateSkipReason } from '../move.ts';
import { audit } from './audit.ts';
import { getDb } from './db/index.ts';
import { areas } from './db/schema.ts';

export interface LateArea {
	id: string;
	name: string;
}

/** Welche der Bereiche sind über die Vorbereitung hinaus (Ruhephase, Tag des Umzugs, abgeschlossen)? */
export async function lateAreas(ids: (string | null | undefined)[]): Promise<LateArea[]> {
	const wanted = [...new Set(ids.filter((id): id is string => !!id))];
	if (wanted.length === 0) return [];
	return getDb()
		.select({ id: areas.id, name: areas.name })
		.from(areas)
		.where(and(inArray(areas.id, wanted), ne(areas.phase, 'preparation')))
		.orderBy(areas.name);
}

export interface LateAnswer {
	/** Häkchen gesetzt und Grund brauchbar */
	ok: boolean;
	reason: string;
	/** Was am Grund oder am Häkchen fehlt; leer, wenn noch gar nicht gefragt wurde */
	error: string;
}

/** Liest Häkchen (`spaet`) und Grund (`grund`) aus dem Formular. */
export function readLateAnswer(form: { get(name: string): unknown }): LateAnswer {
	const reason = String(form.get('grund') ?? '')
		.trim()
		.slice(0, MAX_SKIP_REASON + 1);
	if (form.get('spaet') !== '1') return { ok: false, reason, error: '' };
	const problem = validateSkipReason(reason)?.replace(
		'warum du den Stand trotzdem setzt',
		'warum du das jetzt noch änderst'
	);
	return { ok: !problem, reason: reason.slice(0, MAX_SKIP_REASON), error: problem ?? '' };
}

/** Hält im Verlauf fest, dass und warum die Freigabe eines Bereichs nach Beginn des Umzugs berührt wurde. */
export async function auditLateChange(
	actor: string,
	late: LateArea[],
	reason: string,
	what: string
) {
	for (const a of late) {
		await audit({
			accountId: actor,
			action: 'bereich.spaete_aenderung',
			objectType: 'area',
			objectId: a.id,
			after: { what, reason }
		});
	}
}

/** Meldung für Stellen, an denen es kein Feld für den Grund gibt. */
export const lateRefusal = (late: LateArea[]) =>
	`Der Umzug von ${late.map((a) => `„${a.name}“`).join(', ')} hat schon begonnen. Ändere das auf der Seite der Zeile unter „Mapping“; dort geht es mit Grund.`;
