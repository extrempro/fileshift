import { beforeEach, describe, expect, it } from 'vitest';
import {
	forgetDenied,
	formHasNul,
	formProblem,
	hasEncodedPlain,
	isForeignNavigation,
	isForeignOrigin,
	isUnsupportedBody,
	pageNumber,
	shouldLogDenied,
	urlHasNul,
	zoneOf
} from './request-guard.ts';

const OWN = 'https://fileshift.example.com';

describe('Prüfungen für jede Anfrage', () => {
	beforeEach(forgetDenied);

	it('lässt ändernde Anfragen nur von der eigenen Adresse zu, bei jedem Inhaltstyp', () => {
		expect(isForeignOrigin('POST', OWN, OWN)).toBe(false);
		expect(isForeignOrigin('POST', 'https://evil.example', OWN)).toBe(true);
		expect(isForeignOrigin('POST', null, OWN)).toBe(true);
		expect(isForeignOrigin('POST', 'null', OWN)).toBe(true);
		expect(isForeignOrigin('DELETE', 'https://fileshift.example.com.evil.example', OWN)).toBe(true);
		expect(isForeignOrigin('put', null, OWN)).toBe(true);
		// Lesende Anfragen brauchen keine Herkunft
		expect(isForeignOrigin('GET', null, OWN)).toBe(false);
		expect(isForeignOrigin('HEAD', 'https://evil.example', OWN)).toBe(false);
	});

	it('ordnet eine Anfrage nach der ausgeführten Route zu, nicht nach der Schreibweise', () => {
		const AREA = 'aba2ed96-4489-4e8d-8dde-594b944c5465';
		expect(zoneOf('/it/teams', '/it/teams', undefined)).toEqual({ kind: 'it' });
		expect(zoneOf('/it', '/it', undefined)).toEqual({ kind: 'it' });
		// Kodiert geschrieben führt SvelteKit dieselbe Route aus: Die Route entscheidet
		expect(zoneOf('/it/teams', '/%69t/teams', undefined)).toEqual({ kind: 'it' });
		expect(zoneOf('/it/scan-status', '/i%74/scan-status', undefined)).toEqual({ kind: 'it' });
		expect(zoneOf('/bereich/[id]/zugriff', `/%62ereich/${AREA}/zugriff`, AREA)).toEqual({
			kind: 'bereich',
			areaId: AREA
		});
		// Der Bereich kommt aus dem Parameter der Route, nicht aus dem geschriebenen Pfad
		expect(zoneOf('/bereich/[id]', '/bereich/%61ba', 'aba')).toEqual({
			kind: 'bereich',
			areaId: 'aba'
		});
		expect(zoneOf('/bereich', '/bereich', undefined)).toEqual({ kind: 'bereich', areaId: null });
		// Ohne Route (404) zählt der dekodierte Pfad
		expect(zoneOf(null, '/%69t/gibt-es-nicht', undefined)).toEqual({ kind: 'it' });
		expect(zoneOf(null, `/bereich/${AREA}/nix`, undefined)).toEqual({
			kind: 'bereich',
			areaId: AREA
		});
		// Alles andere ist offen oder prüft selbst
		expect(zoneOf('/anmelden', '/anmelden', undefined)).toBeNull();
		expect(zoneOf('/api/personen', '/api/personen', undefined)).toBeNull();
		expect(zoneOf(null, '/italien', undefined)).toBeNull();
		expect(zoneOf(null, '/%E0%A4%A', undefined)).toBe('invalid');
	});

	it('erkennt kodierte Buchstaben, Ziffern und -._~ im Pfad', () => {
		for (const path of [
			'/%69t',
			'/i%74',
			'/%49T',
			'/it/%2e%2e/x',
			'/a%2Db',
			'/a%5fb',
			'/%31',
			'/%7E'
		])
			expect(hasEncodedPlain(path), path).toBe(true);
		for (const path of [
			'/it/teams',
			'/bereich/aba2ed96',
			'/x/%C3%A4',
			'/a%20b',
			'/a%2Fb',
			'/100%25'
		])
			expect(hasEncodedPlain(path), path).toBe(false);
	});

	it('erkennt das NUL-Zeichen in der Adresse', () => {
		expect(urlHasNul(new URL(`${OWN}/it/einrichten?suche=ab`))).toBe(false);
		expect(urlHasNul(new URL(`${OWN}/it/einrichten?suche=a%00b`))).toBe(true);
		expect(urlHasNul(new URL(`${OWN}/it/einrichten?a%00=1`))).toBe(true);
		expect(urlHasNul(new URL(`${OWN}/it/mapping/%00`))).toBe(true);
		// Andere kodierte Zeichen bleiben erlaubt
		expect(urlHasNul(new URL(`${OWN}/it/einrichten?suche=100%25%20%0A`))).toBe(false);
	});

	it('erkennt das NUL-Zeichen in Formularen, nicht im Inhalt von Dateien', async () => {
		const post = (body: BodyInit, type?: string) =>
			new Request(`${OWN}/x`, {
				method: 'POST',
				body,
				headers: type ? { 'content-type': type } : undefined
			});
		const url = 'application/x-www-form-urlencoded';
		expect(await formHasNul(post('name=A%00B', url))).toBe(true);
		expect(await formHasNul(post('na%00me=A', url))).toBe(true);
		expect(await formHasNul(post('name=100%25&x=%30%30', url))).toBe(false);
		const form = new FormData();
		form.set('text', 'gut');
		form.set('datei', new File(['a\0b'], 'bericht.csv'));
		expect(await formHasNul(post(form))).toBe(false);
		form.set('text', 'schlecht\0');
		expect(await formHasNul(post(form))).toBe(true);
		// Die Kopie lässt die Anfrage lesbar
		const again = post('name=A', url);
		expect(await formHasNul(again)).toBe(false);
		expect(await again.text()).toBe('name=A');
		// Lesende Anfragen und andere Inhaltstypen werden nicht gelesen
		expect(await formHasNul(new Request(`${OWN}/x`))).toBe(false);
		expect(await formHasNul(post('{"a":"\\u0000"}', 'application/json'))).toBe(false);
	});

	it('nimmt bei ändernden Anfragen nur Formulare an', () => {
		const url = 'application/x-www-form-urlencoded';
		expect(isUnsupportedBody('POST', url, '12')).toBe(false);
		expect(isUnsupportedBody('POST', `${url}; charset=UTF-8`, '12')).toBe(false);
		expect(isUnsupportedBody('POST', 'multipart/form-data; boundary=x', '99')).toBe(false);
		expect(isUnsupportedBody('POST', 'application/json', '2')).toBe(true);
		expect(isUnsupportedBody('POST', 'text/plain', '3')).toBe(true);
		expect(isUnsupportedBody('DELETE', 'application/xml', '3')).toBe(true);
		// Ohne Inhalt braucht es keinen Inhaltstyp
		expect(isUnsupportedBody('POST', null, null)).toBe(false);
		expect(isUnsupportedBody('POST', null, '0')).toBe(false);
		expect(isUnsupportedBody('POST', null, '5')).toBe(true);
		expect(isUnsupportedBody('GET', 'application/json', '2')).toBe(false);
	});

	it('meldet ein Formular, das sich nicht lesen lässt', async () => {
		const broken = new Request(`${OWN}/x`, {
			method: 'POST',
			body: 'kaputt',
			headers: { 'content-type': 'multipart/form-data; boundary=x' }
		});
		expect(await formProblem(broken)).toBe('unreadable');
		const fine = new Request(`${OWN}/x`, {
			method: 'POST',
			body: 'a=1',
			headers: { 'content-type': 'application/x-www-form-urlencoded' }
		});
		expect(await formProblem(fine)).toBeNull();
	});

	it('schreibt abgelehnte Zugriffe höchstens einmal je Minute, Person und Adresse', () => {
		expect(shouldLogDenied('a', '/it', 1000)).toBe(true);
		expect(shouldLogDenied('a', '/it', 30_000)).toBe(false);
		expect(shouldLogDenied('a', '/bereich/x', 30_000)).toBe(true);
		expect(shouldLogDenied('b', '/it', 30_000)).toBe(true);
		expect(shouldLogDenied('a', '/it', 61_001)).toBe(true);
	});

	it('schreibt je Person höchstens 20 abgelehnte Zugriffe in zehn Minuten', () => {
		for (let i = 0; i < 20; i++) expect(shouldLogDenied('a', `/it/${i}`, 1000 + i)).toBe(true);
		expect(shouldLogDenied('a', '/it/noch-eine', 2000)).toBe(false);
		// Andere Personen sind davon nicht betroffen, und nach zehn Minuten geht es weiter
		expect(shouldLogDenied('b', '/it/0', 2000)).toBe(true);
		expect(shouldLogDenied('a', '/it/noch-eine', 1000 + 10 * 60_000)).toBe(true);
	});

	it('begrenzt die Seitenzahl', () => {
		expect(pageNumber('3')).toBe(3);
		expect(pageNumber('3.9')).toBe(3);
		expect(pageNumber(null)).toBe(1);
		expect(pageNumber('abc')).toBe(1);
		expect(pageNumber('-5')).toBe(1);
		expect(pageNumber('99999999999999999999')).toBe(1_000_000);
		expect(pageNumber('Infinity')).toBe(1);
	});
});

describe('Downloads, die etwas festhalten', () => {
	const OWN_URL = 'https://fileshift.example.com';
	it('gehen nur aus der Anwendung heraus', () => {
		expect(isForeignNavigation('same-origin', null, OWN_URL)).toBe(false);
		// Link auf fremder Seite, in einer E-Mail, getippte Adresse
		expect(isForeignNavigation('cross-site', `${OWN_URL}/it`, OWN_URL)).toBe(true);
		expect(isForeignNavigation('same-site', null, OWN_URL)).toBe(true);
		expect(isForeignNavigation('none', null, OWN_URL)).toBe(true);
		// Ohne Sec-Fetch-Site zählt der Referer
		expect(isForeignNavigation(null, `${OWN_URL}/it/export`, OWN_URL)).toBe(false);
		expect(isForeignNavigation(null, null, OWN_URL)).toBe(true);
		expect(isForeignNavigation(null, `${OWN_URL}.evil.example/x`, OWN_URL)).toBe(true);
	});
});
