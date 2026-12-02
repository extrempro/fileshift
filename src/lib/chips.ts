// Welcher Stand welche Farbe und welches Symbol bekommt. Eine Stelle für alle Seiten,
// damit „offen“, „wartet“, „gesperrt“ und „fertig“ überall gleich aussehen.
import type { ChipKind } from './icons.ts';

const MAPPING: Record<string, ChipKind> = {
	draft: 'open',
	agreed: 'work',
	released: 'work',
	provisioned: 'work',
	migrated: 'work',
	done: 'done'
};

const SEVERITY: Record<string, ChipKind> = {
	blocker: 'stop',
	warning: 'wait',
	excluded: 'open'
};

const TEAM_ACTION: Record<string, ChipKind> = {
	create: 'open',
	check: 'open',
	exists: 'done',
	blocked: 'stop',
	provisioning: 'work',
	ready: 'done'
};

const WAVE_PHASE: Record<string, ChipKind> = {
	planning: 'open',
	preparation: 'work',
	quiet: 'wait',
	cutover: 'work',
	done: 'done'
};

export const mappingChip = (status: string): ChipKind => MAPPING[status] ?? 'open';
export const severityChip = (severity: string): ChipKind => SEVERITY[severity] ?? 'open';
export const teamActionChip = (action: string): ChipKind => TEAM_ACTION[action] ?? 'open';
export const wavePhaseChip = (phase: string): ChipKind => WAVE_PHASE[phase] ?? 'open';
/** Offene Mengen: nichts offen ist fertig, sonst wartet es auf jemanden. */
export const countChip = (open: number): ChipKind => (open > 0 ? 'wait' : 'done');
