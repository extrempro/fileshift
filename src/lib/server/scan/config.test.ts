import { describe, expect, it } from 'vitest';
import { parseScanSettings } from './config.ts';

function form(values: Record<string, string>): FormData {
	const f = new FormData();
	for (const [k, v] of Object.entries(values)) f.set(k, v);
	return f;
}

const valid = {
	targetPrefixLength: '80',
	localPrefixLength: '60',
	maxLocalPath: '255',
	warnGb: '2,5',
	aclDepth: '4',
	scheduleHour: '3',
	excludeLnk: '1'
};

describe('parseScanSettings', () => {
	it('übernimmt gültige Werte, Komma als Dezimaltrenner', () => {
		const { values, errors } = parseScanSettings(form(valid));
		expect(errors).toEqual({});
		expect(values).toEqual({
			targetPrefixLength: 80,
			localPrefixLength: 60,
			maxLocalPath: 255,
			warnGb: 2.5,
			aclDepth: 4,
			scheduleHour: 3,
			excludeLnk: true,
			scheduleEnabled: false
		});
	});

	it('meldet Werte außerhalb der Grenzen, fehlende und krumme Zahlen', () => {
		const { errors } = parseScanSettings(
			form({
				...valid,
				targetPrefixLength: '400',
				aclDepth: '2.5',
				scheduleHour: '24',
				warnGb: 'viel',
				maxLocalPath: ''
			})
		);
		expect(Object.keys(errors).sort()).toEqual([
			'aclDepth',
			'maxLocalPath',
			'scheduleHour',
			'targetPrefixLength',
			'warnGb'
		]);
		expect(errors.aclDepth).toContain('ganze Zahl von 0 bis 10');
	});
});
