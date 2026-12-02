/** Bezeichnungen für Schritt „Zugriff bestätigen“. Keine Server-Abhängigkeiten. */

/** Teams kennt nur Besitzer und Mitglieder; „nur lesen“ gibt es dort nicht. */
export type AccessRole = 'owner' | 'member';
/** Auswahl im Formular: Rolle, „kein Zugriff“ oder noch offen */
export type AccessChoice = AccessRole | 'none' | '';
export type SpaceKind = 'team' | 'private' | 'shared' | 'archive';

export const ACCESS_ROLE_LABEL: Record<AccessRole, string> = {
	owner: 'Besitzer',
	member: 'Mitglied'
};

export const ACCESS_CHOICE_LABEL: Record<Exclude<AccessChoice, ''>, string> = {
	...ACCESS_ROLE_LABEL,
	none: 'Kein Zugriff'
};

export const RIGHT_LABEL: Record<string, string> = {
	full: 'Vollzugriff',
	change: 'Ändern',
	read: 'Lesen'
};

/** Schlüssel eines Teams, Kanals oder Archivs innerhalb eines Bereichs. */
export function spaceKey(kind: SpaceKind, teamName: string, channelName = ''): string {
	if (kind === 'team') return `team:${teamName}`;
	if (kind === 'archive') return `archive:${teamName}`;
	return `channel:${teamName}/${channelName}`;
}

export function spaceTitle(kind: SpaceKind, teamName: string, channelName = ''): string {
	if (kind === 'team') return `Team „${teamName}“`;
	if (kind === 'archive') return `Archiv „${teamName}“`;
	return `${kind === 'private' ? 'Privater' : 'Geteilter'} Kanal „${channelName}“ im Team „${teamName}“`;
}

/** Welche Rollen es in einem Raum gibt: Ein Archiv hat keine Besitzer aus dem Bereich. */
export function rolesFor(kind: SpaceKind): AccessRole[] {
	return kind === 'archive' ? ['member'] : ['owner', 'member'];
}
