/**
 * Speicherplatz in SharePoint (docs/spec.md, Abschnitt 11a): reine Rechnung.
 * Belegt kommt aus dem Bericht von Microsoft oder von Hand, das Kontingent immer von Hand.
 */

export const GB = 1024 ** 3;
/** Sicherheitsreserve in Prozent des Kontingents, wenn nichts eingestellt ist */
export const DEFAULT_RESERVE = 10;
/** Nur vor der ersten Kopie sperrt der Speicher den Export: Danach steckt der Bereich schon im Verbrauch */
export const FORECAST_PHASES = ['preparation'];

export interface StorageConfig {
	/** Gesamtkontingent des Tenants in GB; null = nicht eingetragen */
	quotaGb: number | null;
	/** Sicherheitsreserve in Prozent des Kontingents */
	reservePercent: number;
	/** Belegten Speicher täglich aus dem Bericht von Microsoft lesen */
	auto: boolean;
}

export interface StorageSample {
	/** Tag, für den der Wert gilt (JJJJ-MM-TT) */
	date: string;
	usedBytes: number;
	source: 'report' | 'manual';
}

export const DEFAULT_STORAGE: StorageConfig = {
	quotaGb: null,
	reservePercent: DEFAULT_RESERVE,
	auto: true
};

export function mergeStorageConfig(stored: unknown): StorageConfig {
	const s = (stored && typeof stored === 'object' ? stored : {}) as Partial<StorageConfig>;
	const quota = Number(s.quotaGb);
	const reserve = Number(s.reservePercent);
	return {
		quotaGb: s.quotaGb !== null && Number.isFinite(quota) && quota > 0 ? quota : null,
		reservePercent:
			Number.isFinite(reserve) && reserve >= 0 && reserve <= 50 ? reserve : DEFAULT_RESERVE,
		auto: s.auto !== false
	};
}

/** Prüft die Eingaben aus dem Formular; errors je Feld. */
export function parseStorageForm(form: FormData): {
	config: StorageConfig;
	usedGb: number | null;
	errors: Record<string, string>;
} {
	const errors: Record<string, string> = {};
	const num = (name: string) =>
		String(form.get(name) ?? '')
			.trim()
			.replace(',', '.');
	const quotaRaw = num('quotaGb');
	const quota = quotaRaw === '' ? null : Number(quotaRaw);
	if (quota !== null && (!Number.isFinite(quota) || quota <= 0 || quota > 100_000_000)) {
		errors.quotaGb = 'Das Kontingent muss eine Zahl in GB sein, größer als 0.';
	}
	const reserve = Number(num('reservePercent') || DEFAULT_RESERVE);
	if (!Number.isFinite(reserve) || reserve < 0 || reserve > 50) {
		errors.reservePercent = 'Die Reserve muss zwischen 0 und 50 Prozent liegen.';
	}
	const usedRaw = num('usedGb');
	const used = usedRaw === '' ? null : Number(usedRaw);
	if (used !== null && (!Number.isFinite(used) || used < 0 || used > 100_000_000)) {
		errors.usedGb = 'Der belegte Speicher muss eine Zahl in GB sein.';
	}
	return {
		config: {
			quotaGb: errors.quotaGb ? null : quota,
			reservePercent: errors.reservePercent ? DEFAULT_RESERVE : reserve,
			auto: form.get('auto') === '1'
		},
		usedGb: errors.usedGb ? null : used,
		errors
	};
}

/**
 * Liest den Bericht „SharePoint-Speicher“ (CSV): belegte Bytes am jüngsten Tag.
 * Gibt es eine Zeile für alle Arten von Sites, zählt sie; sonst die Summe der Arten.
 */
export function parseStorageReport(csv: string): StorageSample | null {
	const lines = csv
		.replace(/^\uFEFF/, '')
		.split(/\r?\n/)
		.filter((l) => l.trim() !== '');
	if (lines.length < 2) return null;
	const head = lines[0].split(',').map((h) => h.trim().toLowerCase());
	const iType = head.indexOf('site type');
	const iUsed = head.indexOf('storage used (byte)');
	const iDate = head.indexOf('report date');
	if (iUsed < 0 || iDate < 0) return null;
	const byDate = new Map<string, { all: number | null; sum: number }>();
	for (const line of lines.slice(1)) {
		const cells = line.split(',').map((c) => c.trim());
		const date = cells[iDate];
		const used = Number(cells[iUsed]);
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(used) || used < 0) continue;
		const d = byDate.get(date) ?? { all: null, sum: 0 };
		if (iType >= 0 && cells[iType].toLowerCase() === 'all') d.all = used;
		else d.sum += used;
		byDate.set(date, d);
	}
	const latest = [...byDate.keys()].sort().pop();
	if (!latest) return null;
	const d = byDate.get(latest)!;
	return { date: latest, usedBytes: d.all ?? d.sum, source: 'report' };
}

/** Fügt einen Messwert ein: je Tag einer, höchstens `keep` Tage. */
export function addSample(samples: StorageSample[], sample: StorageSample, keep = 180) {
	return [...samples.filter((s) => s.date !== sample.date), sample]
		.sort((a, b) => a.date.localeCompare(b.date))
		.slice(-keep);
}

export type StorageLight = 'unknown' | 'ok' | 'tight' | 'short';

export interface StorageState {
	quotaBytes: number | null;
	usedBytes: number | null;
	freeBytes: number | null;
	reserveBytes: number | null;
	/** Stand des Messwerts */
	sample: StorageSample | null;
}

export function storageState(config: StorageConfig, samples: StorageSample[]): StorageState {
	const sample = samples.length > 0 ? samples[samples.length - 1] : null;
	const quotaBytes = config.quotaGb === null ? null : config.quotaGb * GB;
	const usedBytes = sample?.usedBytes ?? null;
	return {
		quotaBytes,
		usedBytes,
		freeBytes: quotaBytes !== null && usedBytes !== null ? quotaBytes - usedBytes : null,
		reserveBytes: quotaBytes !== null ? (quotaBytes * config.reservePercent) / 100 : null,
		sample
	};
}

/**
 * Reicht der Platz für den Umzug eines Bereichs? Knapp: Es passt, aber die Reserve wird angegriffen.
 * `missingBytes` sagt, wie viel bis zur Reserve fehlt.
 */
export function moveLight(
	state: StorageState,
	forecastBytes: number,
	phase: string
): { light: StorageLight; missingBytes: number } {
	if (state.freeBytes === null || state.reserveBytes === null || !FORECAST_PHASES.includes(phase)) {
		return { light: 'unknown', missingBytes: 0 };
	}
	const after = state.freeBytes - forecastBytes;
	if (after < 0) return { light: 'short', missingBytes: Math.ceil(state.reserveBytes - after) };
	if (after < state.reserveBytes)
		return { light: 'tight', missingBytes: Math.ceil(state.reserveBytes - after) };
	return { light: 'ok', missingBytes: 0 };
}

/**
 * Punkte für die Verlaufskurve: x und y zwischen 0 und 1 (y = Anteil am Kontingent bzw.
 * am größten Wert). Weniger als zwei Messwerte ergeben keine Kurve.
 */
export function historyPoints(
	samples: StorageSample[],
	quotaBytes: number | null
): { x: number; y: number }[] {
	if (samples.length < 2) return [];
	const day = (s: StorageSample) => Date.parse(s.date + 'T00:00:00Z') / 86_400_000;
	const first = day(samples[0]);
	const span = Math.max(1, day(samples[samples.length - 1]) - first);
	const top = Math.max(quotaBytes ?? 0, ...samples.map((s) => s.usedBytes), 1);
	return samples.map((s) => ({
		x: (day(s) - first) / span,
		y: Math.min(1, Math.max(0, s.usedBytes / top))
	}));
}

/** Die größten Einträge zuerst, höchstens n. */
export function largest<T extends { bytes: number }>(rows: T[], n = 5): T[] {
	return [...rows].sort((a, b) => b.bytes - a.bytes).slice(0, n);
}
