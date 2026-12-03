/**
 * Erklärtexte, die die IT selbst einträgt und die in der Bereichsansicht erscheinen:
 * wer hilft und wie die neue Ablage außerhalb von Teams heißt und wie man sie erreicht.
 * Was hier steht, gehört dem Betreiber und liegt nur in seiner Datenbank.
 */
import { MAX_HELP_TEXT } from '../area-help.ts';
import { MAX_SHARE_NAME } from '../findings.ts';
import { getSetting, setSetting } from './settings.ts';

export interface HelpTexts {
	/** An wen sich die Bereiche wenden können */
	contact: string;
	/** Wie man nach dem Umzug an die Dateien in der neuen Ablage außerhalb von Teams kommt */
	special: string;
	/** Wie die neue Ablage für die Bereiche heißt; leer: Standardname */
	shareName: string;
}

const clean = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, MAX_HELP_TEXT) : '');
/** Ein Name: eine Zeile, ohne Anführungszeichen (der Name steht in den Texten selbst in Anführungszeichen). */
const cleanName = (v: unknown) =>
	typeof v === 'string'
		? v
				.replace(/[\p{Cc}„“”"]/gu, ' ')
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, MAX_SHARE_NAME)
				.trim()
		: '';

export async function loadHelpTexts(): Promise<HelpTexts> {
	const stored = await getSetting<Partial<HelpTexts> | null>('help.texts', null);
	return {
		contact: clean(stored?.contact),
		special: clean(stored?.special),
		shareName: cleanName(stored?.shareName)
	};
}

export async function saveHelpTexts(
	input: { contact: unknown; special: unknown; shareName: unknown },
	accountId: string
) {
	const before = await loadHelpTexts();
	const after: HelpTexts = {
		contact: clean(input.contact),
		special: clean(input.special),
		shareName: cleanName(input.shareName)
	};
	await setSetting('help.texts', after, accountId);
	return { before, after };
}
