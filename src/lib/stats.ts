/**
 * Statistik über das ganze Projekt: Rechenregeln ohne Server-Abhängigkeiten.
 * Ausgewertet werden Ordner, Bereiche und Funde, nie einzelne Personen.
 */

/** Stand einer Datenmenge auf dem Weg ans Ziel. */
export type VolumeState = 'done' | 'moving' | 'preparing' | 'open';

export const VOLUME_STATES: { key: VolumeState; label: string; meaning: string }[] = [
	{ key: 'done', label: 'umgezogen', meaning: 'Der Bereich ist abgeschlossen.' },
	{
		key: 'moving',
		label: 'im Umzug',
		meaning: 'Der Bereich ist in der Ruhephase oder am Tag des Umzugs.'
	},
	{
		key: 'preparing',
		label: 'in Vorbereitung',
		meaning: 'Die Ordner gehören zu einem Bereich, der Umzug hat noch nicht begonnen.'
	},
	{ key: 'open', label: 'ohne Bereich', meaning: 'Noch keinem Bereich zugeordnet.' }
];

/** Stand des Umzugs eines Bereichs → Stand seiner Datenmenge. */
export function volumeStateOf(phase: string | null): VolumeState {
	if (phase === 'done') return 'done';
	if (phase === 'quiet' || phase === 'cutover') return 'moving';
	return 'preparing';
}

export interface SizedMapping {
	id: string;
	sourceId: string;
	path: string;
	/** Größe des Ordners samt allem darunter; null, wenn er im letzten Scan fehlt */
	bytes: bigint | null;
	files: number | null;
}

const below = (path: string, parent: string) => path.startsWith(`${parent}/`);

/**
 * Was jede Zuordnung selbst umfasst: die Größe ihres Ordners ohne die Ordner darunter, die
 * eine eigene Zuordnung haben. So zählt nichts doppelt, wenn ein Unterordner ein eigener
 * Kanal oder ein Archiv wird.
 */
export function ownSizes(rows: SizedMapping[]): Map<string, { bytes: bigint; files: number }> {
	const out = new Map<string, { bytes: bigint; files: number }>();
	for (const r of rows) out.set(r.id, { bytes: r.bytes ?? 0n, files: r.files ?? 0 });
	for (const r of rows) {
		// Die nächste Zuordnung darüber verliert, was diese hier umfasst
		let parent: SizedMapping | null = null;
		for (const p of rows) {
			if (
				p.sourceId === r.sourceId &&
				below(r.path, p.path) &&
				(!parent || p.path.length > parent.path.length)
			)
				parent = p;
		}
		if (!parent) continue;
		const own = out.get(parent.id)!;
		const bytes = own.bytes - (r.bytes ?? 0n);
		out.set(parent.id, {
			bytes: bytes > 0n ? bytes : 0n,
			files: Math.max(0, own.files - (r.files ?? 0))
		});
	}
	return out;
}

/** Anteil in Prozent, auf eine Stelle; 0 ohne Gesamtmenge. */
export function percent(part: number, total: number): number {
	if (!(total > 0) || !(part > 0)) return 0;
	return Math.min(100, Math.round((part / total) * 1000) / 10);
}

export interface TrendSample {
	/** Tag als JJJJ-MM-TT */
	day: string;
	bytesTotal: number;
	bytesAssigned: number;
	bytesDone: number;
	areas: number;
	areasDone: number;
	blockersOpen: number;
}

/**
 * Punkte für eine Verlaufskurve: x zwischen 0 und 1 nach dem Tag, y zwischen 0 und 1 als
 * Anteil am größten Wert (`top`, mindestens 1). Weniger als zwei Tage ergeben keine Kurve.
 */
export function trendPoints(
	samples: TrendSample[],
	value: (s: TrendSample) => number,
	top?: (s: TrendSample) => number
): { x: number; y: number }[] {
	if (samples.length < 2) return [];
	const day = (s: TrendSample) => Date.parse(`${s.day}T00:00:00Z`) / 86_400_000;
	const first = day(samples[0]);
	const span = Math.max(1, day(samples[samples.length - 1]) - first);
	const max = Math.max(1, ...samples.map((s) => (top ? top(s) : value(s))));
	return samples.map((s) => ({
		x: (day(s) - first) / span,
		y: Math.min(1, Math.max(0, value(s) / max))
	}));
}

/** Die Punkte als Angabe für `<polyline points>` in einem Feld von `width` mal `height`. */
export function polyline(points: { x: number; y: number }[], width: number, height: number) {
	return points
		.map((p) => `${(p.x * width).toFixed(1)},${(height - 1 - p.y * (height - 2)).toFixed(1)}`)
		.join(' ');
}
