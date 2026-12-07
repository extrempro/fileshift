// „1. Struktur prüfen“: die Ordner eines Bereichs, gruppiert nach ihrem neuen Ort,
// mit dem Zustand je Zeile. Reine Funktionen, damit Seite und Tests dasselbe rechnen.
import { DEFAULT_CHANNEL, type MappingTarget } from './mapping.ts';

export interface StructureListRow {
	id: string;
	sourcePath: string;
	target: MappingTarget;
	agreed: boolean;
	locked: boolean;
	openWish: boolean;
	wishes: { status: string }[];
}

/** Zustand einer Zeile, wie ihn die verantwortliche Person sieht. */
export type RowState = 'open' | 'answered' | 'wish' | 'agreed' | 'locked';

export function rowState(r: StructureListRow): RowState {
	if (r.locked) return 'locked';
	if (r.agreed) return 'agreed';
	if (r.openWish) return 'wish';
	// Die IT hat geantwortet, die Person hat noch nicht entschieden
	if (r.wishes.some((w) => w.status === 'answered')) return 'answered';
	return 'open';
}

/** Braucht noch eine Entscheidung der Person (für „Nur offene zeigen“). */
export const needsDecision = (s: RowState) => s === 'open' || s === 'answered';

/**
 * Zählt die Zeilen, die „Alle … passen“ bestätigt: nur die ohne Wunsch. Eine Antwort der IT
 * soll die Person selbst ansehen und einzeln entscheiden.
 */
export const bulkCount = (rows: StructureListRow[]) =>
	rows.filter((r) => rowState(r) === 'open').length;

export type GroupKind = 'team' | 'archive' | 'share';

export interface StructureGroup<R extends StructureListRow> {
	key: string;
	kind: GroupKind;
	name: string;
	rows: { row: R; state: RowState; place: string; note: string }[];
	/** Kanäle, in die kein Ordner kommt (etwa „Allgemein“) */
	emptyChannels: string[];
}

const folderOf = (path: string) => path.split('/').pop() ?? path;
const inFolder = (t: MappingTarget) => (t.targetFolder ? `, Ordner „${t.targetFolder}“` : '');

/** Wohin eine Zeile kommt, kurz, weil die Gruppe Team oder Archiv schon nennt. */
export function placeOf(t: MappingTarget, sourcePath: string): { place: string; note: string } {
	if (t.targetKind === 'nas')
		return {
			place: `Eigener Ordner „${folderOf(sourcePath)}“`,
			note: 'Wer ihn öffnen darf, legst du in Schritt 4 fest.'
		};
	if (t.targetKind === 'archive')
		return {
			place: t.targetFolder ? `Ordner „${t.targetFolder}“` : 'Direkt im Archiv',
			note: 'Zum Nachschlagen, ohne eigenes Team.'
		};
	const name = t.channelName.trim();
	const channel = name || DEFAULT_CHANNEL;
	// Ohne Namen ist es immer „Allgemein“, und das ist nie privat
	const type = name ? t.channelType : 'standard';
	if (type === 'private')
		return {
			place: `Privater Kanal „${channel}“${inFolder(t)}`,
			note: 'Nur ausgewählte Personen aus dem Team.'
		};
	if (type === 'shared')
		return {
			place: `Geteilter Kanal „${channel}“${inFolder(t)}`,
			note: 'Auch Personen aus anderen Teams.'
		};
	return { place: `Kanal „${channel}“${inFolder(t)}`, note: 'Für alle im Team.' };
}

const byText = (a: string, b: string) => a.localeCompare(b, 'de');

/**
 * Gruppen in fester Reihenfolge: Teams, dann Archive, dann die Ablage außerhalb von Teams.
 * In einem Team steht „Allgemein“ vorne, dann die Kanäle nach Namen.
 */
export function structureGroups<R extends StructureListRow>(
	rows: R[],
	shareName: string
): StructureGroup<R>[] {
	const groups = new Map<string, StructureGroup<R>>();
	const order = new Map<string, string>();
	for (const row of rows) {
		const t = row.target;
		const kind: GroupKind =
			t.targetKind === 'nas' ? 'share' : t.targetKind === 'archive' ? 'archive' : 'team';
		const name = kind === 'share' ? shareName : t.teamName.trim();
		const key = `${kind}:${name.toLowerCase()}`;
		order.set(key, `${kind === 'team' ? 0 : kind === 'archive' ? 1 : 2}:${name.toLowerCase()}`);
		const g = groups.get(key) ?? { key, kind, name, rows: [], emptyChannels: [] };
		g.rows.push({ row, state: rowState(row), ...placeOf(t, row.sourcePath) });
		groups.set(key, g);
	}
	const channelOf = (t: MappingTarget) => t.channelName.trim() || DEFAULT_CHANNEL;
	return [...groups.values()]
		.sort((a, b) => byText(order.get(a.key)!, order.get(b.key)!))
		.map((g) => {
			if (g.kind === 'team') {
				g.rows.sort((a, b) => {
					const ca = channelOf(a.row.target);
					const cb = channelOf(b.row.target);
					if (ca !== cb)
						return ca === DEFAULT_CHANNEL ? -1 : cb === DEFAULT_CHANNEL ? 1 : byText(ca, cb);
					return byText(a.row.sourcePath, b.row.sourcePath);
				});
				// „Allgemein“ gibt es in jedem Team, auch ohne Ordner
				if (!g.rows.some((r) => channelOf(r.row.target) === DEFAULT_CHANNEL))
					g.emptyChannels = [DEFAULT_CHANNEL];
			} else g.rows.sort((a, b) => byText(a.row.sourcePath, b.row.sourcePath));
			return g;
		});
}
