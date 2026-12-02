import { describe, expect, it } from 'vitest';
import { itNextStep, type FlowNumbers } from './next-step.ts';

const base: FlowNumbers = {
	hasScan: true,
	sources: 1,
	unmapped: 0,
	mapped: 5,
	areas: 2,
	areasReleased: 0,
	areasWithoutOwner: 0,
	releasedWithoutWave: 0,
	teams: 2,
	teamsReady: 0,
	rowsToProvision: 0,
	rowsDone: 0,
	openRequests: 0
};

describe('itNextStep', () => {
	it('folgt dem Ablauf: erst Analyse, dann Planung, Abstimmung, Umzug', () => {
		const all = {
			...base,
			unmapped: 3,
			areasWithoutOwner: 1,
			openRequests: 2,
			releasedWithoutWave: 1,
			rowsToProvision: 4
		};
		expect(itNextStep({ ...all, sources: 0 })!.path).toBe('/it/quellen');
		expect(itNextStep({ ...all, hasScan: false })!.path).toBe('/it/pruefbericht');
		expect(itNextStep(all)!.path).toBe('/it/vorschlaege');
		expect(itNextStep({ ...all, unmapped: 0 })!.path).toBe('/it/zustaendigkeiten');
		expect(itNextStep({ ...all, unmapped: 0, areasWithoutOwner: 0 })!.path).toBe('/it/rueckfragen');
		expect(itNextStep({ ...base, releasedWithoutWave: 1, rowsToProvision: 4 })!.path).toBe(
			'/it/wellen'
		);
		expect(itNextStep({ ...base, rowsToProvision: 4 })!.path).toBe('/it/teams');
		expect(itNextStep(base)).toBeNull();
	});

	it('formuliert Einzahl und Mehrzahl', () => {
		expect(itNextStep({ ...base, unmapped: 1 })!.title).toBe('1 Ordner hat noch kein Ziel.');
		expect(itNextStep({ ...base, unmapped: 3 })!.title).toBe('3 Ordner haben noch kein Ziel.');
		expect(itNextStep({ ...base, openRequests: 1 })!.title).toContain('1 Rückfrage wartet');
	});
});
