import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { loadScanSettings, parseScanSettings, saveScanSettings } from '#lib/server/scan/config.ts';

export async function load({ locals }) {
	return { settings: await loadScanSettings(), isAdmin: isItAdmin(locals.principal) };
}

export const actions = {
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
