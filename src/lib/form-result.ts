/**
 * Was nach einer Aktion als Rückmeldung eingeblendet wird. Die Aktionen liefern ihre Texte
 * unter Schlüsseln wie `message`, `moveMessage`, `error`, `saveError`.
 */
const firstText = (data: unknown, pattern: RegExp): string | null => {
	if (!data || typeof data !== 'object') return null;
	for (const [key, value] of Object.entries(data)) {
		if (pattern.test(key) && typeof value === 'string' && value.trim()) return value;
	}
	return null;
};

export const FALLBACK_ERROR = 'Das hat nicht geklappt. Bitte prüf die markierten Angaben.';

export function resultToast(result: {
	type: string;
	data?: unknown;
}): { kind: 'ok' | 'bad'; text: string } | null {
	if (result.type === 'success') {
		const text = firstText(result.data, /^message$|Message$/);
		return text ? { kind: 'ok', text } : null;
	}
	if (result.type === 'failure') {
		return { kind: 'bad', text: firstText(result.data, /^error$|Error$/) ?? FALLBACK_ERROR };
	}
	if (result.type === 'error')
		return { kind: 'bad', text: 'Das hat nicht geklappt. Bitte versuch es noch einmal.' };
	return null;
}

/** Führt die Weiterleitung auf dieselbe Seite? Dann bleibt die Scrollposition. */
export function samePage(location: string, current: string): boolean {
	return location.split(/[?#]/)[0] === current;
}
