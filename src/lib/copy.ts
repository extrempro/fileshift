/** Text in die Zwischenablage legen und das Ergebnis einblenden. Nur im Browser. */
import { toast } from './toast.svelte.ts';

export async function copyText(text: string, done: string) {
	try {
		await navigator.clipboard.writeText(text);
		toast('ok', done);
	} catch {
		toast('bad', 'Das Kopieren hat nicht geklappt. Markiere den Text und kopiere ihn von Hand.');
	}
}
