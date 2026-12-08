/**
 * Mapping: Zuordnung eines Quellordners zu einem Ziel in Teams/SharePoint
 * (docs/spec.md, Abschnitte 7 bis 9). Reine Funktionen ohne Server-Abhängigkeiten,
 * damit die Pfadlänge im Editor live und auf dem Server gleich berechnet wird.
 */

export type TargetKind = 'team' | 'archive' | 'nas';
export type ChannelType = 'standard' | 'private' | 'shared';

export const TARGET_KIND_LABEL: Record<TargetKind, string> = {
	team: 'Team',
	archive: 'Archiv (Site ohne Team)',
	nas: 'Neue Ablage außerhalb von Teams'
};

export const CHANNEL_TYPE_LABEL: Record<ChannelType, string> = {
	standard: 'Standardkanal',
	private: 'Privater Kanal',
	shared: 'Geteilter Kanal'
};

export const MAPPING_STATUS_LABEL: Record<string, string> = {
	draft: 'Entwurf',
	agreed: 'abgestimmt',
	released: 'freigegeben',
	provisioned: 'bereitgestellt',
	migrated: 'migriert',
	done: 'abgeschlossen'
};

export const MAX_TARGET_PATH = 400;
/** Name des Standardkanals in neuen Teams */
export const DEFAULT_CHANNEL = 'Allgemein';

export interface MappingTarget {
	targetKind: TargetKind;
	teamName: string;
	channelName: string;
	channelType: ChannelType;
	targetFolder: string;
}

/**
 * Kurzname einer Site, wie ihn Microsoft 365 aus dem Namen bildet: ohne
 * Leerzeichen und Sonderzeichen, Umlaute ohne Punkte. Das ist eine Schätzung,
 * bis das Team angelegt ist; dann gilt die echte Adresse.
 */
export function siteSlug(name: string): string {
	return name
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/ß/g, 'ss')
		.replace(/[^A-Za-z0-9_-]/g, '')
		.slice(0, 64);
}

/**
 * Pfad am Ziel vor dem Inhalt des Quellordners, z. B.
 * /sites/Finanzen/Shared Documents/Allgemein/Jahresabschluss/
 * Leer beim Ziel „Neue Ablage außerhalb von Teams“.
 */
export function targetPrefix(t: MappingTarget): string {
	if (t.targetKind === 'nas') return '';
	const folder = t.targetFolder.replace(/^\/+|\/+$/g, '');
	const tail = folder ? `${folder}/` : '';
	const team = siteSlug(t.teamName);
	if (t.targetKind === 'archive') return `/sites/${team}/Shared Documents/${tail}`;
	const channel = t.channelName || DEFAULT_CHANNEL;
	// Private und geteilte Kanäle haben eine eigene Site
	const site = t.channelType === 'standard' ? team : `${team}-${siteSlug(channel)}`;
	return `/sites/${site}/Shared Documents/${channel}/${tail}`;
}

/**
 * Länge des längsten Zielpfads. maxRel: Länge des längsten Pfads unterhalb des
 * Quellordners (relativ zu ihm), null wenn noch nicht bekannt.
 */
export function longestTargetPath(t: MappingTarget, maxRel: number | null): number | null {
	if (t.targetKind === 'nas' || maxRel === null) return null;
	return targetPrefix(t).length + maxRel;
}

const INVALID = /["*:<>?/\\|]/;
const CHANNEL_INVALID = /[~#%&*{}+/\\:<>?|'"]/;

/** Prüft die Zielangaben; gibt Meldungen je Feld zurück. */
/**
 * Kanalname und Zielordner stehen am Anfang einer Zelle der Datei für Migration Manager. Die Datei
 * ist ein Maschinenformat und kann Zellen nicht entschärfen; Excel läse solche Werte als Formel.
 */
const FORMULA_START = /^[=+\-@]/;
const FORMULA_WHY = 'Excel läse den Wert in der Liste für Migration Manager sonst als Formel.';

export function validateTarget(t: MappingTarget): Record<string, string> {
	const errors: Record<string, string> = {};
	if (t.targetKind === 'nas') return errors;
	if (!t.teamName.trim()) {
		errors.teamName =
			t.targetKind === 'team'
				? 'Bitte gib den Namen des Teams an.'
				: 'Bitte gib den Namen der Archiv-Site an.';
	} else if (t.teamName.length > 120) {
		errors.teamName = 'Der Name darf höchstens 120 Zeichen lang sein.';
	} else if (!siteSlug(t.teamName)) {
		errors.teamName = 'Der Name muss Buchstaben oder Ziffern enthalten.';
	}
	if (t.targetKind === 'team') {
		const c = t.channelName;
		if (c.length > 50)
			errors.channelName = 'Der Name des Kanals darf höchstens 50 Zeichen lang sein.';
		else if (CHANNEL_INVALID.test(c) || c.startsWith('_') || c.startsWith('.') || c.endsWith('.')) {
			errors.channelName =
				'Der Name des Kanals enthält unzulässige Zeichen (z. B. # % & * : / ? " \').';
		} else if (t.channelType !== 'standard' && !c.trim()) {
			errors.channelName = 'Private und geteilte Kanäle brauchen einen Namen.';
		} else if (FORMULA_START.test(c)) {
			errors.channelName = `Der Name des Kanals darf nicht mit = + - oder @ beginnen. ${FORMULA_WHY}`;
		}
	}
	for (const segment of t.targetFolder.split('/').filter(Boolean)) {
		if (INVALID.test(segment) || segment !== segment.trim() || segment.length > 200) {
			errors.targetFolder = 'Der Zielordner enthält unzulässige Zeichen oder Leerzeichen am Rand.';
		}
	}
	if (t.targetFolder.length > 300) errors.targetFolder = 'Der Zielordner ist zu lang.';
	if (FORMULA_START.test(t.targetFolder.split('/').filter(Boolean)[0] ?? ''))
		errors.targetFolder = `Der Zielordner darf nicht mit = + - oder @ beginnen. ${FORMULA_WHY}`;
	return errors;
}

/** Kurze Beschreibung des Ziels für Listen. */
export function describeTarget(t: MappingTarget): string {
	if (t.targetKind === 'nas') return 'Neue Ablage außerhalb von Teams';
	if (t.targetKind === 'archive')
		return `Archiv „${t.teamName}“${t.targetFolder ? ` › ${t.targetFolder}` : ''}`;
	const channel = t.channelName || DEFAULT_CHANNEL;
	return `${t.teamName} › ${channel}${t.targetFolder ? ` › ${t.targetFolder}` : ''}`;
}

/** Das Ziel in einfachen Worten, für die Bereichsansicht. */
export function describeTargetPlain(
	t: MappingTarget,
	shareName = 'Ablage außerhalb von Teams'
): { place: string; note: string } {
	const folder = t.targetFolder ? `, Ordner „${t.targetFolder}“` : '';
	if (t.targetKind === 'nas') {
		return {
			place: `Kommt nach „${shareName}“`,
			note: 'Dieser Ordner zieht nicht nach Teams. Er kommt als Ganzes in einen eigenen Ordner eures Bereichs. Wer ihn dort öffnen darf, legst du in Schritt 4 fest.'
		};
	}
	if (t.targetKind === 'archive') {
		return {
			place: `Archiv „${t.teamName}“${folder}`,
			note: 'Ein Ablageort zum Nachschlagen, ohne eigenes Team in Teams.'
		};
	}
	const channel = t.channelName || DEFAULT_CHANNEL;
	if (t.channelType === 'private') {
		return {
			place: `Team „${t.teamName}“, privater Kanal „${channel}“${folder}`,
			note: 'Einen privaten Kanal sehen nur ausgewählte Personen aus dem Team.'
		};
	}
	if (t.channelType === 'shared') {
		return {
			place: `Team „${t.teamName}“, geteilter Kanal „${channel}“${folder}`,
			note: 'Ein geteilter Kanal kann auch Personen aus anderen Teams einbeziehen.'
		};
	}
	return {
		place: `Team „${t.teamName}“, Kanal „${channel}“${folder}`,
		note: 'Alle Mitglieder des Teams sehen diesen Kanal.'
	};
}
