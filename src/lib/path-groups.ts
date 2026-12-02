/**
 * Zu lange Pfade bündeln: Welcher Ordner verursacht die meisten, und um wie viele
 * Zeichen muss sein Name mindestens kürzer werden? (docs/spec.md, Abschnitt 9, Schritt 2)
 *
 * Gezählt wird nur der Teil des Pfads unterhalb des zugeordneten Ordners: Nur dieser
 * Teil zieht mit um, also bringt nur dort das Kürzen etwas.
 *
 * Die Ordner bauen aufeinander auf: Jeder gekürzte Name verkürzt alle Pfade darunter,
 * auch wenn er allein noch nicht reicht.
 */

/** So lang soll ein Ordnername nach dem Kürzen mindestens bleiben. */
export const MIN_NAME = 8;

export interface LongPath {
	/** Pfad relativ zur Quelle */
	path: string;
	/** Länge des Teils, der am Ziel zählt (ab dem zugeordneten Ordner) */
	relLength: number;
	/** Zeichen über der Grenze */
	excess: number;
}

export interface PathGroup {
	/** Der Ordner, dessen Name gekürzt werden soll (Pfad relativ zur Quelle) */
	folder: string;
	/** Ordner darüber, leer auf der obersten Ebene */
	parent: string;
	name: string;
	/** So viele Zeichen muss der Name mindestens kürzer werden */
	cut: number;
	/** So viele zu lange Einträge sind in Ordnung, wenn alle Ordner der Liste gekürzt sind */
	fixes: number;
	/** So viele Einträge darunter sind auch dann noch zu lang */
	helps: number;
	/** Beispiel für einen kürzeren Namen, leer wenn keins sinnvoll ist */
	suggestion: string;
}

export interface PathGroups {
	groups: PathGroup[];
	/** Einträge, die auch danach noch zu lang sind */
	rest: number;
	total: number;
}

const FILLER =
	/[\s._-]+(und|oder|der|die|das|des|dem|den|mit|für|von|vom|zum|zur|zu|im|in|am|an)$/i;

/**
 * Kürzt einen Namen auf höchstens max Zeichen, und zwar an einer Wortgrenze.
 * Ohne passende Wortgrenze gibt es keinen Vorschlag: Mitten im Wort abgeschnitten hilft niemandem.
 */
export function shortenName(name: string, max: number): string {
	if (max < MIN_NAME || max >= name.length) return '';
	const cut = name.slice(0, max + 1);
	const boundary = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('_'), cut.lastIndexOf('-'));
	if (boundary < MIN_NAME) return '';
	let short = cut.slice(0, boundary).replace(/[\s._-]+$/, '');
	while (FILLER.test(short)) short = short.replace(FILLER, '');
	return short.length >= MIN_NAME ? short : '';
}

/** Ordner unterhalb des zugeordneten Ordners, die im Pfad vorkommen. */
function foldersOf(item: LongPath): { folder: string; name: string }[] {
	const out: { folder: string; name: string }[] = [];
	const start = Math.max(0, item.path.length - item.relLength);
	let from = start;
	for (let i = start; i < item.path.length; i++) {
		if (item.path[i] !== '/') continue;
		if (i > from) out.push({ folder: item.path.slice(0, i), name: item.path.slice(from, i) });
		from = i + 1;
	}
	return out;
}

/**
 * Wählt nacheinander den Ordner, dessen Kürzen die meisten noch offenen Einträge behebt.
 * Ein Name wird höchstens so weit gekürzt, dass MIN_NAME Zeichen bleiben. Behebt kein
 * einzelner Ordner mehr etwas, kommt der dran, unter dem die meisten offenen Einträge liegen;
 * er verkürzt sie für den nächsten. Ein Ordner kann dabei mehrmals gekürzt werden.
 */
export function groupLongPaths(items: LongPath[], maxGroups = 5): PathGroups {
	const candidates = new Map<string, { name: string; room: number; items: number[] }>();
	items.forEach((item, index) => {
		for (const f of foldersOf(item)) {
			const room = f.name.length - MIN_NAME;
			if (room <= 0) continue;
			const c = candidates.get(f.folder) ?? { name: f.name, room, items: [] };
			c.items.push(index);
			candidates.set(f.folder, c);
		}
	});

	/** Wie viele Zeichen jeder Eintrag noch zu lang ist */
	const left = items.map((i) => i.excess);
	const isOpen = (i: number) => left[i] > 0;
	// Ein Ordner kann mehrmals drankommen; seine Schritte werden zu einem Eintrag zusammengezählt
	const picked = new Map<string, PathGroup>();
	const full = () => picked.size >= maxGroups;
	while (left.some((n) => n > 0)) {
		let best: { folder: string; fixable: number; under: number; room: number } | null = null;
		for (const [folder, c] of candidates) {
			if (c.room <= 0 || (full() && !picked.has(folder))) continue;
			const under = c.items.filter(isOpen);
			if (under.length === 0) continue;
			const fixable = under.filter((i) => left[i] <= c.room).length;
			const better =
				!best ||
				fixable > best.fixable ||
				(fixable === best.fixable &&
					(under.length > best.under ||
						(under.length === best.under &&
							(c.room > best.room ||
								// Bei Gleichstand der Ordner weiter oben: Er ist leichter zu finden
								(c.room === best.room && folder.length < best.folder.length)))));
			if (better) best = { folder, fixable, under: under.length, room: c.room };
		}
		if (!best) break;
		const c = candidates.get(best.folder)!;
		const under = c.items.filter(isOpen);
		const fixable = under.filter((i) => left[i] <= c.room);
		const cut =
			fixable.length > 0
				? Math.max(...fixable.map((i) => left[i]))
				: Math.min(c.room, Math.max(...under.map((i) => left[i])));
		for (const i of under) left[i] -= cut;
		c.room -= cut;
		const fixes = under.filter((i) => !isOpen(i)).length;
		const slash = best.folder.lastIndexOf('/');
		const g = picked.get(best.folder) ?? {
			folder: best.folder,
			parent: slash < 0 ? '' : best.folder.slice(0, slash),
			name: c.name,
			cut: 0,
			fixes: 0,
			helps: 0,
			suggestion: ''
		};
		g.cut += cut;
		g.fixes += fixes;
		picked.set(best.folder, g);
	}
	// Ein Ordner, unter dem am Ende nichts in Ordnung ist, ist kein Rat: Dort hilft nur der Dateiname
	const groups = [...picked.values()].filter((g) =>
		candidates.get(g.folder)!.items.some((i) => !isOpen(i))
	);
	for (const g of groups) {
		const c = candidates.get(g.folder)!;
		g.helps = c.items.filter(isOpen).length;
		g.suggestion = shortenName(g.name, g.name.length - g.cut);
	}
	return { groups, rest: left.filter((n) => n > 0).length, total: items.length };
}
