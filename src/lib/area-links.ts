/**
 * Wohin der Knopf der Leiste und die Knöpfe der Umzugs-Checkliste führen.
 */
import { resolve } from '$app/paths';
import type { BarLink } from './area-bar.ts';
import type { TaskLink } from './move-checklist.ts';

/** Adresse zu einer Aufgabe der Checkliste */
export function taskHref(id: string, link: TaskLink): string {
	switch (link) {
		case 'teams':
			return resolve('/it/teams');
		case 'export':
			return resolve('/it/zustaendigkeiten/[id]/export', { id });
		case 'exportDiff':
			return `${resolve('/it/zustaendigkeiten/[id]/export', { id })}#seit-export`;
		case 'lock':
			return resolve('/it/zustaendigkeiten/[id]/schreibschutz', { id });
		case 'scan':
			return resolve('/it/pruefbericht');
		case 'ablage':
			return resolve('/it/zustaendigkeiten/[id]/ablage', { id });
		case 'reports':
			return resolve('/it/zustaendigkeiten/[id]/berichte', { id });
		case 'cleanup':
			return `${resolve('/it/zustaendigkeiten/[id]/export', { id })}#nacharbeit`;
		case 'check':
			return `${resolve('/it/zustaendigkeiten/[id]/berichte', { id })}#gegenprobe`;
		case 'purge':
			return resolve('/it/zustaendigkeiten/[id]/loeschen', { id });
	}
}

/** Adresse einer Phase im Reiter „Umzug“ */
export const phaseHref = (id: string, phase: string) =>
	`${resolve('/it/zustaendigkeiten/[id]/umzug', { id })}#phase-${phase}`;

/** Adresse zum Knopf der Leiste; leer, wenn es keinen gibt. */
export function barHref(id: string, link: BarLink): string {
	if (!link) return '';
	if (link.kind === 'task') {
		const t = link.task;
		if (t.link && t.kind !== 'confirm' && t.kind !== 'phase') return taskHref(id, t.link);
		return phaseHref(id, link.phase);
	}
	switch (link.link) {
		case 'setup':
			return `${resolve('/it/einrichten')}?bereich=${id}`;
		case 'people':
			return `${resolve('/it/zustaendigkeiten/[id]', { id })}#personen`;
		case 'requests':
			return resolve('/it/rueckfragen');
		default:
			return resolve('/it/zustaendigkeiten/[id]/umzug', { id });
	}
}
