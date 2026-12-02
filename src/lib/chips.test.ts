import { describe, expect, it } from 'vitest';
import { countChip, mappingChip, severityChip, teamActionChip, wavePhaseChip } from './chips.ts';

describe('Chips', () => {
	it('ordnet den Stand einer Zuordnung zu', () => {
		expect(mappingChip('draft')).toBe('open');
		expect(mappingChip('agreed')).toBe('work');
		expect(mappingChip('done')).toBe('done');
	});
	it('ordnet Stufen, Teams und Phasen zu', () => {
		expect(severityChip('blocker')).toBe('stop');
		expect(severityChip('warning')).toBe('wait');
		expect(teamActionChip('blocked')).toBe('stop');
		expect(teamActionChip('exists')).toBe('done');
		expect(teamActionChip('provisioning')).toBe('work');
		expect(wavePhaseChip('quiet')).toBe('wait');
		expect(wavePhaseChip('done')).toBe('done');
	});
	it('fällt bei Unbekanntem auf „offen“ zurück', () => {
		expect(mappingChip('x')).toBe('open');
		expect(severityChip('x')).toBe('open');
		expect(teamActionChip('x')).toBe('open');
		expect(wavePhaseChip('x')).toBe('open');
	});
	it('zeigt offene Mengen als wartend', () => {
		expect(countChip(2)).toBe('wait');
		expect(countChip(0)).toBe('done');
	});
});
