/**
 * Namensmuster für Teams (docs/spec.md, Abschnitt 10). Das Muster enthält genau
 * einmal den Platzhalter {name}, z. B. „ABT-{name}“. Keine Server-Abhängigkeiten.
 */

export const NAME_PLACEHOLDER = '{name}';
export const DEFAULT_PATTERN = NAME_PLACEHOLDER;
export const MAX_TEAM_NAME = 120;

const INVALID = /["*:<>?/\\|#%&{}~]/;

/** Prüft ein Muster; gibt die Meldung oder null zurück. */
export function validatePattern(pattern: string): string | null {
	const p = pattern.trim();
	const parts = p.split(NAME_PLACEHOLDER);
	if (parts.length !== 2) return `Das Muster muss genau einmal ${NAME_PLACEHOLDER} enthalten.`;
	const fixed = parts.join('');
	if (fixed.length > 40) return 'Der feste Teil des Musters darf höchstens 40 Zeichen lang sein.';
	if (INVALID.test(fixed))
		return 'Das Muster enthält Zeichen, die in Teamnamen nicht erlaubt sind.';
	return null;
}

/** Setzt einen Namen in das Muster ein. */
export function applyPattern(pattern: string, name: string): string {
	const [before, after] = pattern.trim().split(NAME_PLACEHOLDER);
	const room = Math.max(1, MAX_TEAM_NAME - before.length - (after ?? '').length);
	return `${before}${name.trim().slice(0, room)}${after ?? ''}`.trim();
}

/** Passt ein Teamname zum Muster? */
export function matchesPattern(pattern: string, teamName: string): boolean {
	const [before, after] = pattern.trim().split(NAME_PLACEHOLDER);
	const name = teamName.trim();
	return (
		name.length > before.length + (after ?? '').length &&
		name.startsWith(before) &&
		name.endsWith(after ?? '')
	);
}
