import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { loadHelpTexts, saveHelpTexts } from '#lib/server/help-texts.ts';
import { loadScanSettings, parseScanSettings, saveScanSettings } from '#lib/server/scan/config.ts';

export async function load({ locals }) {
	const [settings, help] = await Promise.all([loadScanSettings(), loadHelpTexts()]);
	return { settings, help, isAdmin: isItAdmin(locals.principal) };
}

export const actions = {
	hilfetexte: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const result = await saveHelpTexts(
			{ contact: form.get('contact'), special: form.get('special') },
			locals.principal!.accountId
		);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'einstellungen.hilfetexte',
			objectType: 'setting',
			objectId: 'help.texts',
			// nur ob etwas eingetragen ist: Die Texte können Namen enthalten
			before: { contact: result.before.contact !== '', special: result.before.special !== '' },
			after: { contact: result.after.contact !== '', special: result.after.special !== '' }
		});
		return {
			helpMessage: 'Die Texte sind gespeichert und erscheinen ab sofort in der Bereichsansicht.'
		};
	},

	speichern: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const { values, errors } = parseScanSettings(await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { errors, values });
		const before = await loadScanSettings();
		await saveScanSettings(values, locals.principal!.accountId);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'einstellungen.scan',
			objectType: 'setting',
			objectId: 'scan',
			before,
			after: values
		});
		return { message: 'Gespeichert. Die Werte gelten ab dem nächsten Scan.' };
	}
};
