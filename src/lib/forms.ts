/**
 * Gemeinsamer Baustein für alle Formulare: `use:enhance={stay}`.
 * Die Seite lädt nicht neu und springt nicht; Eingaben und aufgeklappte Stellen bleiben.
 * Der Knopf ist gesperrt, solange gespeichert wird; die Rückmeldung wird eingeblendet.
 * Ohne JavaScript schickt der Browser das Formular wie gewohnt ab.
 */
import { tick } from 'svelte';
import type { SubmitFunction } from '$app/forms';
import { goto } from '$app/navigation';
import { resultToast, samePage } from './form-result.ts';
import { toast } from './toast.svelte.ts';

type Result = Parameters<Exclude<Awaited<ReturnType<SubmitFunction>>, void>>[0]['result'];

export interface StayOptions {
	/** Nach der Aktion, wenn die Seite wieder aktuell ist */
	after?: (result: Result) => void;
}

const TEXT_TYPES = ['text', 'search', 'email', 'url', 'tel'];

/** Leert die Textfelder eines Eingabe-Formulars (`data-clear`) und meldet das an gebundene Felder. */
function clear(form: HTMLFormElement) {
	for (const el of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
		'input, textarea'
	)) {
		if (el instanceof HTMLInputElement && !TEXT_TYPES.includes(el.type)) continue;
		el.value = '';
		el.dispatchEvent(new Event('input', { bubbles: true }));
	}
}

export function stayWith(options: StayOptions = {}): SubmitFunction {
	return ({ submitter, formElement }) => {
		const button = submitter instanceof HTMLButtonElement ? submitter : null;
		if (button) {
			button.disabled = true;
			button.setAttribute('aria-busy', 'true');
		}
		return async ({ result, update }) => {
			try {
				if (result.type === 'redirect') {
					const here = samePage(result.location, window.location.pathname);
					// eslint-disable-next-line svelte/no-navigation-without-resolve -- Adresse kommt von der eigenen Aktion
					await goto(result.location, { refreshAll: true, reset: !here });
				} else {
					await update({ reset: false });
				}
			} finally {
				if (button?.isConnected) {
					button.disabled = false;
					button.removeAttribute('aria-busy');
				}
			}
			const note = resultToast(result);
			if (note) toast(note.kind, note.text);
			if (
				(result.type === 'success' || result.type === 'redirect') &&
				formElement.isConnected &&
				formElement.hasAttribute('data-clear')
			)
				clear(formElement);
			await tick();
			options.after?.(result);
		};
	};
}

export const stay: SubmitFunction = stayWith();
