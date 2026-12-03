/**
 * Bereiche einrichten: Rolle eines Ordners (Team, Kanal, …) und die Vorschau
 * „So sieht es in Teams aus“. Reine Funktionen ohne Server-Abhängigkeiten.
 */
import { DEFAULT_CHANNEL, type MappingTarget } from './mapping.ts';

/** Was aus einem Ordner am Ziel wird. „inherit“: nichts Eigenes, er kommt mit dem Ordner darüber. */
export type FolderRole = 'team' | 'channel' | 'private' | 'inherit' | 'archive' | 'share';

export const FOLDER_ROLES: FolderRole[] = [
	'team',
	'channel',
	'private',
	'inherit',
	'archive',
	'share'
];

export const FOLDER_ROLE_LABEL: Record<FolderRole, string> = {
	team: 'Eigenes Team',
	channel: 'Kanal',
	private: 'Privater Kanal',
	inherit: 'Ordner im Kanal',
	archive: 'Archiv',
	share: 'Neue Ablage außerhalb von Teams'
};

export const FOLDER_ROLE_MEANING: Record<FolderRole, string> = {
	team: 'Der Ordner wird ein eigenes Team; sein Inhalt landet im Kanal „Allgemein“.',
	channel: 'Der Ordner wird ein Kanal im Team, für alle Mitglieder sichtbar.',
	private: 'Der Ordner wird ein Kanal im Team, den nur ausgewählte Personen sehen.',
	inherit: 'Der Ordner bleibt ein normaler Unterordner und kommt mit dem Ordner darüber.',
	archive: 'Der Ordner kommt in ein Archiv zum Nachschlagen, ohne eigenes Team.',
	share: 'Der Ordner zieht nicht nach Teams, sondern in die neue Ablage des Bereichs.'
};

export const isFolderRole = (v: unknown): v is FolderRole =>
	typeof v === 'string' && (FOLDER_ROLES as string[]).includes(v);

/** Die Rolle, die eine Zuordnung heute hat. */
export function roleOfTarget(t: MappingTarget): Exclude<FolderRole, 'inherit'> {
	if (t.targetKind === 'nas') return 'share';
	if (t.targetKind === 'archive') return 'archive';
	if (!t.channelName) return 'team';
	return t.channelType === 'private' ? 'private' : 'channel';
}

/**
 * Das Ziel zu einer Rolle. `team` ist der Name des Teams bzw. Archivs, `channel` der Name
 * des Kanals. „inherit“ hat kein eigenes Ziel (null): Die Zeile entfällt.
 */
export function targetForRole(
	role: FolderRole,
	names: { team: string; channel: string }
): MappingTarget | null {
	const none = { channelName: '', channelType: 'standard' as const, targetFolder: '' };
	switch (role) {
		case 'inherit':
			return null;
		case 'share':
			return { targetKind: 'nas', teamName: '', ...none };
		case 'archive':
			return { targetKind: 'archive', teamName: names.team.trim(), ...none };
		case 'team':
			return { targetKind: 'team', teamName: names.team.trim(), ...none };
		case 'channel':
		case 'private':
			return {
				targetKind: 'team',
				teamName: names.team.trim(),
				channelName: names.channel.trim(),
				channelType: role === 'private' ? 'private' : 'standard',
				targetFolder: ''
			};
	}
}

export interface RoleHint {
	role: FolderRole;
	/** Ein Satz, warum */
	reason: string;
}

/**
 * Vorschlag für die Rolle eines Ordners, der zu einem Bereich dazukommt.
 * `hasTeam`: Der Bereich hat schon ein Team. `under`: Der Ordner liegt in einem Ordner des Bereichs.
 */
export function suggestRole(f: {
	hasTeam: boolean;
	under: boolean;
	/** Eigene, nicht geerbte Rechte */
	ownRights: boolean;
	/** Anteil der Dateien, die seit 3 Jahren unverändert sind, in Prozent */
	inactiveShare3y: number | null;
}): RoleHint {
	if ((f.inactiveShare3y ?? 0) > 90)
		return { role: 'archive', reason: 'Seit drei Jahren wurde hier fast nichts geändert.' };
	if (!f.hasTeam && !f.under)
		return { role: 'team', reason: 'Der erste Ordner des Bereichs wird das Team.' };
	if (f.ownRights)
		return {
			role: 'private',
			reason: 'Der Ordner hat eigene Rechte: Hier dürfen nicht alle dasselbe wie im Ordner darüber.'
		};
	if (f.under) return { role: 'inherit', reason: 'Dieselben Rechte wie der Ordner darüber.' };
	return { role: 'channel', reason: 'Ein weiterer Ordner des Bereichs wird ein Kanal im Team.' };
}

export interface PreviewRow {
	sourcePath: string;
	target: MappingTarget;
}

export interface TeamsPreview {
	teams: {
		name: string;
		channels: { name: string; private: boolean; folders: string[] }[];
	}[];
	archives: { name: string; folders: string[] }[];
	/** Ordner, die in die neue Ablage außerhalb von Teams kommen */
	share: string[];
	privateChannels: number;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'de');

/** „So sieht es in Teams aus“: Teams mit Kanälen, Archive und neue Ablage, jeweils mit den Ordnern. */
export function teamsPreview(rows: PreviewRow[]): TeamsPreview {
	const teams = new Map<
		string,
		Map<string, { name: string; private: boolean; folders: string[] }>
	>();
	const teamNames = new Map<string, string>();
	const archives = new Map<string, { name: string; folders: string[] }>();
	const share: string[] = [];
	const sorted = [...rows].sort((a, b) => a.sourcePath.localeCompare(b.sourcePath, 'de'));
	for (const r of sorted) {
		const t = r.target;
		const folder = t.targetFolder ? `${r.sourcePath} → Ordner „${t.targetFolder}“` : r.sourcePath;
		if (t.targetKind === 'nas') {
			share.push(r.sourcePath);
			continue;
		}
		const key = t.teamName.trim().toLowerCase();
		if (t.targetKind === 'archive') {
			const a = archives.get(key) ?? { name: t.teamName.trim(), folders: [] };
			a.folders.push(folder);
			archives.set(key, a);
			continue;
		}
		if (!teamNames.has(key)) teamNames.set(key, t.teamName.trim());
		const channels = teams.get(key) ?? new Map();
		const cName = t.channelName.trim() || DEFAULT_CHANNEL;
		const cKey = cName.toLowerCase();
		const c = channels.get(cKey) ?? { name: cName, private: false, folders: [] };
		if (t.channelName.trim() && t.channelType === 'private') c.private = true;
		c.folders.push(folder);
		channels.set(cKey, c);
		teams.set(key, channels);
	}
	const general = DEFAULT_CHANNEL.toLowerCase();
	const out = [...teams.entries()]
		.map(([key, channels]) => {
			// „Allgemein“ gibt es in jedem Team, auch wenn kein Ordner hineinkommt
			if (!channels.has(general))
				channels.set(general, { name: DEFAULT_CHANNEL, private: false, folders: [] });
			return {
				name: teamNames.get(key)!,
				channels: [...channels.values()].sort((a, b) =>
					a.name === DEFAULT_CHANNEL ? -1 : b.name === DEFAULT_CHANNEL ? 1 : byName(a, b)
				)
			};
		})
		.sort(byName);
	return {
		teams: out,
		archives: [...archives.values()].sort(byName),
		share,
		privateChannels: out.reduce((n, t) => n + t.channels.filter((c) => c.private).length, 0)
	};
}

/** Letzter Teil eines Pfads. */
export const folderName = (path: string) => path.split('/').pop() ?? path;

/** Liegt `path` in `parent` (echt darunter)? */
export const isBelow = (path: string, parent: string) => path.startsWith(`${parent}/`);

/** Aus einer Auswahl nur die obersten Ordner: Was in einem gewählten Ordner liegt, entfällt. */
export function topMost<T extends { sourceId: string; path: string }>(items: T[]): T[] {
	return items.filter(
		(i) => !items.some((o) => o !== i && o.sourceId === i.sourceId && isBelow(i.path, o.path))
	);
}
