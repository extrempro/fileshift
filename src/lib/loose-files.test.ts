import { describe, expect, it } from 'vitest';
import { parentsWithoutTarget } from './loose-files.ts';

describe('Dateien ohne Ziel', () => {
	it('nennt oberste Ebene, Sammelordner und Ordner über Zuordnungen', () => {
		const result = parentsWithoutTarget(
			['a', 'b'],
			[
				{ sourceId: 'a', path: 'Abteilungen/Finanzen' },
				{ sourceId: 'a', path: 'Abteilungen/Finanzen/Löhne' },
				{ sourceId: 'a', path: 'Projekte/2026/Bau' },
				{ sourceId: 'a', path: 'Marketing' }
			],
			[{ sourceId: 'a', path: 'Abteilungen' }]
		);
		expect(result.get('a')).toEqual(['', 'Abteilungen', 'Projekte', 'Projekte/2026']);
		// Ein Laufwerk ohne Zuordnung: nur die oberste Ebene (die Ordner stehen ohnehin „ohne Bereich“)
		expect(result.get('b')).toEqual(['']);
	});

	it('lässt aus, was selbst zugeordnet ist oder darunter liegt', () => {
		const result = parentsWithoutTarget(
			['a'],
			[
				{ sourceId: 'a', path: 'Abteilungen' },
				{ sourceId: 'a', path: 'Abteilungen/Finanzen' }
			],
			[{ sourceId: 'a', path: 'Abteilungen/Finanzen' }]
		);
		expect(result.get('a')).toEqual(['']);
		expect(parentsWithoutTarget(['a'], [{ sourceId: 'a', path: '' }], []).get('a')).toEqual([]);
	});
});
