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
	releasedWithoutDate: 0,
	overdue: 0,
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
			releasedWithoutDate: 1,
			overdue: 1,
			rowsToProvision: 4
		};
		expect(itNextStep({ ...all, sources: 0 })!.path).toBe('/it/quellen');
		expect(itNextStep({ ...all, hasScan: false })!.path).toBe('/it/pruefbericht');
		expect(itNextStep(all)!.path).toBe('/it/einrichten');
		expect(itNextStep({ ...all, unmapped: 0 })!.path).toBe('/it?zeige=it');
		expect(itNextStep({ ...all, unmapped: 0, areasWithoutOwner: 0 })!.path).toBe('/it/rueckfragen');
		// Erst die Teams, dann der Tag des Umzugs, dann überschrittene Fristen
		expect(itNextStep({ ...base, releasedWithoutDate: 1, rowsToProvision: 4 })!.path).toBe(
			'/it/teams'
		);
		const date = itNextStep({ ...base, releasedWithoutDate: 1, overdue: 2 })!;
		expect(date.path).toBe('/it?zeige=it');
		expect(date.title).toBe('1 freigegebener Bereich hat noch keinen Tag des Umzugs.');
		expect(itNextStep({ ...base, overdue: 2 })!.path).toBe('/it?zeige=overdue');
		expect(itNextStep({ ...base, overdue: 2 })!.title).toBe(
			'2 Bereiche haben die Frist überschritten.'
		);
		expect(itNextStep(base)).toBeNull();
	});

	it('formuliert Einzahl und Mehrzahl', () => {
		expect(itNextStep({ ...base, unmapped: 1 })!.title).toBe('1 Ordner hat noch keinen Bereich.');
		expect(itNextStep({ ...base, unmapped: 3 })!.title).toBe('3 Ordner haben noch keinen Bereich.');
		expect(itNextStep({ ...base, openRequests: 1 })!.title).toContain('1 Rückfrage wartet');
	});
});
