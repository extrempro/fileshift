// Die Einführung für Verantwortliche („So läuft der Umzug“): Texte aus den echten Zahlen des
// Bereichs. Reine Funktionen, damit Seite und Tests dasselbe rechnen.

export interface IntroFacts {
	/** Ordner des Bereichs (Zeilen der Zuordnung) */
	folders: number;
	/** verschiedene Teams unter den Zielen */
	teams: number;
	/** verschiedene Archive unter den Zielen */
	archives: number;
	/** Ordner, die in die Ablage außerhalb von Teams kommen */
	share: number;
	/** bis zu drei Beispiele „Ordner → Kanal“ für die Grafik */
	examples: { folder: string; channel: string }[];
}

const count = (n: number, one: string, many: string) =>
	`${n === 1 ? 'ein' : n} ${n === 1 ? one : many}`;

/** „kommen in 2 Teams und ein Archiv“ – leer, wenn noch nichts zugeordnet ist. */
export function targetsText(f: IntroFacts): string {
	const parts: string[] = [];
	if (f.teams > 0) parts.push(count(f.teams, 'Team', 'Teams'));
	if (f.archives > 0) parts.push(count(f.archives, 'Archiv', 'Archive'));
	if (f.share > 0) parts.push('die Ablage außerhalb von Teams');
	if (parts.length === 0) return '';
	const list =
		parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} und ${parts.at(-1)}`;
	return `kommen in ${list}`;
}

/** Ganze Tage bis zu einem Datum (heute = 0), nach dem Kalender, nicht nach Stunden. */
export function daysUntil(day: Date, now: Date): number {
	const start = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
	const end = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
	return Math.round((end - start) / 86_400_000);
}

export function daysLeftText(day: Date, now: Date): string {
	const d = daysUntil(day, now);
	if (d < 0) return d === -1 ? 'seit gestern vorbei' : `seit ${-d} Tagen vorbei`;
	if (d === 0) return 'heute';
	return d === 1 ? 'noch 1 Tag' : `noch ${d} Tage`;
}

/** „Was auf dich wartet“: je Schritt 1 bis 4 der Stand, ein fertiger Schritt als erledigt. */
export function waiting(
	steps: { nr: number; ok: boolean; detail: string }[],
	labels: Record<number, string>
): { nr: number; label: string; text: string; done: boolean }[] {
	return steps
		.filter((s) => s.nr >= 1 && s.nr <= 4)
		.map((s) => ({
			nr: s.nr,
			label: labels[s.nr] ?? '',
			text: s.ok ? 'erledigt' : s.detail,
			done: s.ok
		}));
}

export const INTRO_PARTS = [
	'Worum es geht',
	'Dein Bereich',
	'Was du tust',
	'Was danach passiert',
	'Los geht’s'
] as const;
