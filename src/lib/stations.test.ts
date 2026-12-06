import { describe, expect, it } from 'vitest';
import { parseDay } from './move.ts';
import {
	STATIONS,
	STATUS_WORDS,
	areaStatus,
	isWorkFilter,
	matchesFilter,
	type StationInput
} from './stations.ts';

const step = (nr: number, ok: boolean) => ({
	nr,
	label: `Schritt ${nr}`,
	ok,
	detail: `Detail ${nr}`
});
const base: StationInput = {
	mappings: 2,
	owners: 1,
	ownersReleased: 0,
	steps: [step(1, true), step(2, true), step(3, true), step(4, true)],
	released: true,
	targets: 2,
	targetsReady: 2,
	phase: 'preparation',
	cutoverDate: parseDay('2027-03-15'),
	openRequests: 0,
	writeLocked: false
};

describe('areaStatus', () => {
	it('geht die acht Stationen der Reihe nach', () => {
		const at = (o: Partial<StationInput>) => areaStatus({ ...base, ...o });
		expect(at({ mappings: 0 })).toMatchObject({
			current: 'folders',
			word: 'Ordner fehlen',
			who: 'it',
			link: 'setup'
		});
		expect(at({ owners: 0, released: false })).toMatchObject({
			current: 'owners',
			word: 'Verantwortliche fehlen',
			link: 'people'
		});
		const agree = at({
			released: false,
			steps: [step(1, true), step(2, false), step(3, false), step(4, true)]
		});
		expect(agree).toMatchObject({
			current: 'agree',
			word: 'in Abstimmung',
			who: 'area',
			link: null
		});
		expect(agree.next).toBe('Der Bereich ist bei Schritt 2 „Schritt 2“: Detail 2');
		expect(at({ released: false })).toMatchObject({
			current: 'release',
			word: 'wartet auf Freigabe',
			who: 'area'
		});
		expect(at({ targetsReady: 1 })).toMatchObject({
			current: 'teams',
			word: 'Teams anlegen',
			who: 'it',
			link: 'teams'
		});
		expect(at({})).toMatchObject({ current: 'copy', word: 'bereit zum Kopieren', link: 'export' });
		expect(at({ cutoverDate: null })).toMatchObject({ current: 'copy', link: 'dates' });
		expect(at({ phase: 'quiet' })).toMatchObject({
			current: 'cutover',
			word: 'Ruhephase',
			who: 'it',
			link: 'lock'
		});
		expect(at({ phase: 'quiet', writeLocked: true })).toMatchObject({
			current: 'cutover',
			link: 'dates'
		});
		expect(at({ phase: 'cutover' })).toMatchObject({
			current: 'done',
			word: 'Tag des Umzugs',
			link: 'reports'
		});
		expect(at({ phase: 'done' })).toMatchObject({
			current: null,
			word: 'abgeschlossen',
			who: null,
			chip: 'done'
		});
	});

	it('markiert die Stationen als erledigt, jetzt dran oder später', () => {
		const s = areaStatus({ ...base, released: false }).stations;
		expect(s.map((x) => x.state)).toEqual([
			'done',
			'done',
			'done',
			'now',
			'later',
			'later',
			'later',
			'later'
		]);
		expect(s.map((x) => x.label)).toEqual(STATIONS.map((x) => x.label));
		expect(areaStatus({ ...base, phase: 'done' }).stations.every((x) => x.state === 'done')).toBe(
			true
		);
	});

	it('eine frühere offene Station geht vor, auch wenn der Stand schon weiter ist', () => {
		// Stand „Ruhephase“ gesetzt, aber die Freigabe wurde zurückgesetzt
		expect(areaStatus({ ...base, phase: 'quiet', released: false }).current).toBe('release');
	});

	it('bei einer offenen Rückfrage ist die IT dran', () => {
		const s = areaStatus({ ...base, released: false, steps: [step(1, false)], openRequests: 2 });
		expect(s).toMatchObject({ current: 'agree', who: 'it', link: 'requests' });
		expect(s.next).toBe('2 Rückfragen des Bereichs warten auf deine Antwort.');
		expect(
			areaStatus({ ...base, released: false, steps: [step(1, false)], openRequests: 1 }).next
		).toContain('1 Rückfrage des Bereichs wartet');
	});

	it('nennt bei mehreren Verantwortlichen, wie viele freigegeben haben', () => {
		expect(areaStatus({ ...base, released: false, owners: 3, ownersReleased: 1 }).next).toContain(
			'1 von 3 Verantwortlichen'
		);
	});

	it('ohne Ziel in Teams gilt „Teams angelegt“ mit der Freigabe als erledigt', () => {
		// Alles kommt in die neue Ablage: Es gibt nichts anzulegen
		expect(areaStatus({ ...base, targets: 0, targetsReady: 0 }).current).toBe('copy');
	});

	it('hat für jede Station ein Statuswort', () => {
		expect(STATUS_WORDS).toHaveLength(STATIONS.length + 1);
		expect(new Set(STATUS_WORDS.map((w) => w.label)).size).toBe(STATUS_WORDS.length);
	});
});

describe('Filter der Arbeitsliste', () => {
	it('filtert nach „bei mir“, „beim Bereich“ und „überfällig“', () => {
		const row = { who: 'area' as const, overdue: true };
		expect(matchesFilter('all', row)).toBe(true);
		expect(matchesFilter('area', row)).toBe(true);
		expect(matchesFilter('it', row)).toBe(false);
		expect(matchesFilter('overdue', row)).toBe(true);
		expect(matchesFilter('overdue', { who: 'it', overdue: false })).toBe(false);
		expect(matchesFilter('it', { who: null, overdue: false })).toBe(false);
		expect(isWorkFilter('it')).toBe(true);
		expect(isWorkFilter('alle')).toBe(false);
	});
});

describe('alte Ordner nach dem Umzug', () => {
	const done = { ...base, phase: 'done' as const, writeLocked: true };
	const now = new Date('2027-08-01T10:00:00Z');

	it('sagt bis wann sie stehen bleiben', () => {
		const s = areaStatus({ ...done, doneAt: new Date('2027-03-01T10:00:00Z') }, now);
		expect(s).toMatchObject({ chip: 'done', who: null, link: null });
		expect(s.next).toContain('bis Mi., 01.09.2027 schreibgeschützt');
	});

	it('erinnert nach sechs Monaten ans Löschen', () => {
		const s = areaStatus({ ...done, doneAt: new Date('2027-01-15T10:00:00Z') }, now);
		expect(s).toMatchObject({
			chip: 'wait',
			who: 'it',
			link: 'purge',
			linkLabel: 'Alte Ordner löschen'
		});
		expect(s.next).toContain('seit Do., 15.07.2027');
	});

	it('erinnert auch, wenn eine frühere Station übersprungen wurde', () => {
		const s = areaStatus(
			{ ...done, released: false, doneAt: new Date('2027-01-15T10:00:00Z') },
			now
		);
		expect(s).toMatchObject({ link: 'purge', who: 'it' });
		// Vor Ablauf bleibt die übersprungene Station sichtbar
		expect(
			areaStatus({ ...done, released: false, doneAt: new Date('2027-07-01T10:00:00Z') }, now)
				.current
		).toBe('release');
	});

	it('ist fertig, wenn gelöscht ist', () => {
		const s = areaStatus({ ...done, doneAt: new Date('2027-01-15T10:00:00Z'), purged: true }, now);
		expect(s).toMatchObject({ chip: 'done', who: null, link: null });
		expect(s.next).toContain('gelöscht');
		// Ohne Datum (Bereich vor dieser Version abgeschlossen und nicht nachgetragen)
		expect(areaStatus(done, now).next).toBe(
			'Der Bereich ist umgezogen. Hier ist nichts mehr zu tun.'
		);
	});
});
