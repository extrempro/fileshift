import { describe, expect, it } from 'vitest';
import {
	describeTarget,
	describeTargetPlain,
	longestTargetPath,
	siteSlug,
	targetPrefix,
	validateTarget,
	type MappingTarget
} from './mapping.ts';

const team = (over: Partial<MappingTarget> = {}): MappingTarget => ({
	targetKind: 'team',
	teamName: 'Finanzen',
	channelName: '',
	channelType: 'standard',
	targetFolder: '',
	...over
});

describe('siteSlug', () => {
	it('entfernt Leerzeichen, Sonderzeichen und Punkte über Umlauten', () => {
		expect(siteSlug('Finanzen & Controlling')).toBe('FinanzenControlling');
		expect(siteSlug('Öffentlichkeitsarbeit Süd')).toBe('OffentlichkeitsarbeitSud');
		expect(siteSlug('Straße 1')).toBe('Strasse1');
		expect(siteSlug('!!!')).toBe('');
	});
});

describe('targetPrefix', () => {
	it('Standardkanal liegt in der Site des Teams', () => {
		expect(targetPrefix(team())).toBe('/sites/Finanzen/Shared Documents/Allgemein/');
		expect(
			targetPrefix(team({ channelName: 'Berichte', targetFolder: '/Jahresabschluss/2019/' }))
		).toBe('/sites/Finanzen/Shared Documents/Berichte/Jahresabschluss/2019/');
	});

	it('private und geteilte Kanäle haben eine eigene Site', () => {
		expect(targetPrefix(team({ channelName: 'Controlling', channelType: 'private' }))).toBe(
			'/sites/Finanzen-Controlling/Shared Documents/Controlling/'
		);
		expect(
			targetPrefix(
				team({ teamName: 'Einkauf', channelName: 'Rechnungsprüfung', channelType: 'shared' })
			)
		).toBe('/sites/Einkauf-Rechnungsprufung/Shared Documents/Rechnungsprüfung/');
	});

	it('Archiv ohne Kanal, NAS ohne Ziel', () => {
		expect(
			targetPrefix(
				team({ targetKind: 'archive', teamName: 'Archiv Transfer', targetFolder: 'Alt' })
			)
		).toBe('/sites/ArchivTransfer/Shared Documents/Alt/');
		expect(targetPrefix(team({ targetKind: 'nas' }))).toBe('');
	});
});

describe('longestTargetPath', () => {
	it('Präfix plus längster Pfad unterhalb des Quellordners', () => {
		expect(longestTargetPath(team(), 100)).toBe(
			'/sites/Finanzen/Shared Documents/Allgemein/'.length + 100
		);
		expect(longestTargetPath(team(), null)).toBeNull();
		expect(longestTargetPath(team({ targetKind: 'nas' }), 100)).toBeNull();
	});
});

describe('validateTarget', () => {
	it('verlangt einen Namen und prüft Kanal und Zielordner', () => {
		expect(validateTarget(team())).toEqual({});
		expect(validateTarget(team({ teamName: ' ' }))).toHaveProperty('teamName');
		// Formelzeichen am Anfang: stünden ungeschützt in der Datei für Migration Manager
		for (const c of ['=cmd', '+1', '-2', '@SUM(1)'])
			expect(validateTarget(team({ channelName: c }))).toHaveProperty('channelName');
		expect(validateTarget(team({ targetFolder: '@SUM(1)/x' }))).toHaveProperty('targetFolder');
		expect(validateTarget(team({ targetFolder: 'Alt/-2026' }))).toEqual({});
		expect(validateTarget(team({ channelName: 'Plan-B' }))).toEqual({});
		expect(validateTarget(team({ teamName: '§§' }))).toHaveProperty('teamName');
		expect(validateTarget(team({ channelName: 'A/B' }))).toHaveProperty('channelName');
		expect(validateTarget(team({ channelType: 'private' }))).toHaveProperty('channelName');
		expect(validateTarget(team({ channelName: 'x'.repeat(51) }))).toHaveProperty('channelName');
		expect(validateTarget(team({ targetFolder: 'Alt/Neu: 2024' }))).toHaveProperty('targetFolder');
		expect(validateTarget(team({ targetFolder: 'Alt/ Neu' }))).toHaveProperty('targetFolder');
		expect(validateTarget(team({ targetKind: 'nas', teamName: '' }))).toEqual({});
	});
});

describe('describeTarget', () => {
	it('beschreibt das Ziel kurz', () => {
		expect(describeTarget(team({ targetFolder: 'Alt' }))).toBe('Finanzen › Allgemein › Alt');
		expect(describeTarget(team({ targetKind: 'archive', teamName: 'Archiv' }))).toBe(
			'Archiv „Archiv“'
		);
		expect(describeTarget(team({ targetKind: 'nas' }))).toBe('Neue Ablage außerhalb von Teams');
	});
});

describe('describeTargetPlain', () => {
	const base = {
		teamName: 'Finanzen',
		channelName: '',
		channelType: 'standard' as const,
		targetFolder: ''
	};
	it('beschreibt das Ziel ohne Fachbegriffe', () => {
		expect(describeTargetPlain({ ...base, targetKind: 'team' }).place).toBe(
			'Team „Finanzen“, Kanal „Allgemein“'
		);
		expect(
			describeTargetPlain({
				...base,
				targetKind: 'team',
				channelType: 'private',
				channelName: 'Löhne',
				targetFolder: 'Alt'
			}).place
		).toBe('Team „Finanzen“, privater Kanal „Löhne“, Ordner „Alt“');
		expect(describeTargetPlain({ ...base, targetKind: 'archive' }).place).toBe('Archiv „Finanzen“');
		expect(describeTargetPlain({ ...base, targetKind: 'nas' }).place).toBe(
			'Kommt nach „Ablage außerhalb von Teams“'
		);
	});
});
