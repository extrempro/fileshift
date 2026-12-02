/** Gemeinsame Prüfungen für die Aktionen der Bereichsansicht. */
import { error } from '@sveltejs/kit';
import { isAreaLocked } from './release-state.ts';

/** Nach einer Freigabe sind die Entscheidungen gesperrt, bis sie zurückgenommen wird. */
export async function requireOpenArea(areaId: string): Promise<void> {
	if (await isAreaLocked(areaId)) {
		error(
			409,
			'Der Bereich ist freigegeben. Ändern lässt sich erst wieder etwas, wenn eine verantwortliche Person die Freigabe zurücknimmt.'
		);
	}
}
