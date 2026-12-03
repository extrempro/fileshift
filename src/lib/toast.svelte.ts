/** Eingeblendete Rückmeldungen nach einer Aktion (unten rechts, siehe Toaster.svelte). */
export interface Toast {
	id: number;
	kind: 'ok' | 'bad';
	text: string;
}

let next = 1;
export const toasts = $state<Toast[]>([]);

export function dismiss(id: number) {
	const i = toasts.findIndex((t) => t.id === id);
	if (i >= 0) toasts.splice(i, 1);
}

/** Zeigt eine Meldung; Erfolg verschwindet nach 6 Sekunden, ein Fehler nach 12. */
export function toast(kind: Toast['kind'], text: string) {
	const id = next++;
	// Höchstens drei auf einmal, die älteste weicht
	while (toasts.length >= 3) toasts.shift();
	toasts.push({ id, kind, text });
	setTimeout(() => dismiss(id), kind === 'ok' ? 6000 : 12000);
}
