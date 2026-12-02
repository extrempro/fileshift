/**
 * Erklärtexte, die die IT selbst einträgt und die in der Bereichsansicht erscheinen:
 * wer hilft und wie man die Dateien erreicht, die auf dem Laufwerk bleiben.
 * Was hier steht, gehört dem Betreiber und liegt nur in seiner Datenbank.
 */
import { MAX_HELP_TEXT } from '../area-help.ts';
import { getSetting, setSetting } from './settings.ts';

export interface HelpTexts {
	/** An wen sich die Bereiche wenden können */
	contact: string;
	/** Wie man nach dem Umzug an die Dateien kommt, die auf dem Laufwerk bleiben */
	special: string;
}

const clean = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, MAX_HELP_TEXT) : '');

export async function loadHelpTexts(): Promise<HelpTexts> {
	const stored = await getSetting<Partial<HelpTexts> | null>('help.texts', null);
	return { contact: clean(stored?.contact), special: clean(stored?.special) };
}

export async function saveHelpTexts(
	input: { contact: unknown; special: unknown },
	accountId: string
) {
	const before = await loadHelpTexts();
	const after: HelpTexts = { contact: clean(input.contact), special: clean(input.special) };
	await setSetting('help.texts', after, accountId);
	return { before, after };
}
