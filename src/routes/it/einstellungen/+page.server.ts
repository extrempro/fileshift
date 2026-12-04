import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import { loadHelpTexts, saveHelpTexts } from '#lib/server/help-texts.ts';
import { loadScanSettings, parseScanSettings, saveScanSettings } from '#lib/server/scan/config.ts';
import { loadNasSettings, saveNasSettings } from '#lib/server/share-move.ts';
import { loadStorage, saveStorage } from '#lib/server/storage.ts';
import { GB, parseStorageForm } from '#lib/storage.ts';

export async function load({ locals }) {
	const [settings, help, storage, nas] = await Promise.all([
		loadScanSettings(),
		loadHelpTexts(),
		loadStorage(),
		loadNasSettings()
	]);
	return {
		settings,
		help,
		nas,
		storage: {
			config: storage.config,
			status: storage.status,
			sample: storage.state.sample,
			usedGb: storage.state.usedBytes === null ? null : storage.state.usedBytes / GB
		},
		isAdmin: isItAdmin(locals.principal)
	};
}

export const actions = {
	speicher: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const { config, usedGb, errors } = parseStorageForm(await request.formData());
		if (Object.keys(errors).length > 0) return fail(400, { storageErrors: errors });
		const change = await saveStorage(config, usedGb, locals.principal!.accountId);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'einstellungen.speicher',
			objectType: 'setting',
			objectId: 'storage.config',
			before: change.before,
			after: { ...change.after, usedGb }
		});
		return { storageMessage: 'Die Angaben zum Speicher sind gespeichert.' };
	},

	ablage: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const input = {
			volume: form.get('volume'),
			share: form.get('share'),
			accountFormat: form.get('accountFormat'),
			domain: form.get('domain'),
			groupPattern: form.get('groupPattern'),
			extraEntries: form.get('extraEntries'),
			lockPrincipal: form.get('lockPrincipal')
		};
		const result = await saveNasSettings(input, locals.principal!.accountId);
		if (Object.keys(result.errors).length > 0) {
			return fail(400, {
				nasErrors: result.errors,
				nasValues: Object.fromEntries(
					Object.entries(input).map(([k, v]) => [
						k,
						String(v ?? '').slice(0, k === 'extraEntries' ? 2000 : 130)
					])
				)
			});
		}
		await audit({
			accountId: locals.principal!.accountId,
			action: 'einstellungen.ablage',
			objectType: 'setting',
			objectId: 'nas.move',
			before: result.before,
			after: result.after
		});
		return { nasMessage: 'Die Angaben zur neuen Ablage sind gespeichert.' };
	},

	hilfetexte: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const result = await saveHelpTexts(
			{
				contact: form.get('contact'),
				special: form.get('special'),
				shareName: form.get('shareName')
			},
			locals.principal!.accountId
		);
		await audit({
			accountId: locals.principal!.accountId,
			action: 'einstellungen.hilfetexte',
			objectType: 'setting',
			objectId: 'help.texts',
			// nur ob etwas eingetragen ist: Die Texte können Namen enthalten
			before: {
				contact: result.before.contact !== '',
				special: result.before.special !== '',
				shareName: result.before.shareName !== ''
			},
			after: {
				contact: result.after.contact !== '',
				special: result.after.special !== '',
				shareName: result.after.shareName !== ''
			}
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
