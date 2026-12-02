/**
 * Speicherplatz in SharePoint (docs/spec.md, Abschnitt 11a).
 * Belegt: täglich aus dem Bericht „SharePoint-Speicher“ von Microsoft Graph
 * (Reports.Read.All) oder von Hand. Kontingent: von Hand, Graph liefert es nicht.
 */
import {
	addSample,
	GB,
	mergeStorageConfig,
	parseStorageReport,
	storageState,
	type StorageConfig,
	type StorageSample
} from '../storage.ts';
import { GraphError, graphReportCsv } from './graph.ts';
import { getSetting, setSetting } from './settings.ts';

export interface StorageStatus {
	/** Letzter Versuch, den Bericht zu lesen */
	at: string | null;
	error: string | null;
}

const today = (now: Date) => now.toISOString().slice(0, 10);

function cleanSamples(stored: unknown): StorageSample[] {
	if (!Array.isArray(stored)) return [];
	return stored.filter(
		(s): s is StorageSample =>
			!!s &&
			typeof s === 'object' &&
			typeof (s as StorageSample).date === 'string' &&
			Number.isFinite((s as StorageSample).usedBytes)
	);
}

export async function loadStorage() {
	const [config, samples, status] = await Promise.all([
		getSetting<unknown>('storage.config', null),
		getSetting<unknown>('storage.samples', null),
		getSetting<StorageStatus | null>('storage.status', null)
	]);
	const merged = mergeStorageConfig(config);
	const list = cleanSamples(samples);
	return {
		config: merged,
		samples: list,
		status: status ?? { at: null, error: null },
		state: storageState(merged, list)
	};
}

/** Speichert die Einstellungen; ein von Hand eingetragener Wert zählt als Messwert von heute. */
export async function saveStorage(
	config: StorageConfig,
	usedGb: number | null,
	accountId: string,
	now = new Date()
) {
	const before = await loadStorage();
	await setSetting('storage.config', config, accountId);
	if (usedGb !== null) {
		const sample: StorageSample = { date: today(now), usedBytes: usedGb * GB, source: 'manual' };
		await setSetting('storage.samples', addSample(before.samples, sample), accountId);
	}
	return { before: before.config, after: config };
}

/**
 * Liest den Bericht, höchstens einmal am Tag. Vom Worker aufgerufen; ein Fehler
 * wird nur vermerkt, damit die Anzeige sagen kann, warum der Wert alt ist.
 */
export async function refreshStorage(
	now = new Date(),
	read: () => Promise<string> = () =>
		graphReportCsv("/reports/getSharePointSiteUsageStorage(period='D7')")
): Promise<'skipped' | 'ok' | 'failed'> {
	const { config, samples, status } = await loadStorage();
	if (!config.auto) return 'skipped';
	if (status.at && status.at.slice(0, 10) === today(now)) return 'skipped';
	let error: string | null = null;
	try {
		const sample = parseStorageReport(await read());
		if (!sample) {
			error = 'Der Bericht von Microsoft enthielt keine brauchbaren Werte.';
		} else {
			// Ein jüngerer, von Hand eingetragener Wert bleibt der aktuelle
			const manual = samples.find((s) => s.source === 'manual' && s.date >= sample.date);
			if (!manual) await setSetting('storage.samples', addSample(samples, sample), null);
		}
	} catch (err) {
		error =
			err instanceof GraphError && err.status === 403
				? 'Microsoft 365 hat den Zugriff abgelehnt. Der App fehlt vermutlich die Berechtigung Reports.Read.All.'
				: err instanceof Error
					? err.message
					: String(err);
	}
	await setSetting('storage.status', { at: now.toISOString(), error }, null);
	return error ? 'failed' : 'ok';
}
