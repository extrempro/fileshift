/** Einstellungen des Scans lesen, prüfen und speichern (Seite „Einstellungen“). */
import { getSetting, setSetting } from '../settings.ts';
import { aclDepth } from './acl.ts';
import { scheduleHour } from './queue.ts';
import { DEFAULT_RULES, mergeRules } from './rules.ts';

const GIB = 1024 ** 3;

export interface ScanSettings {
	/** Angenommene Länge des Ziel-Präfix, solange es kein Mapping gibt */
	targetPrefixLength: number;
	localPrefixLength: number;
	maxLocalPath: number;
	/** Ab dieser Größe (GB) gilt eine Datei als „sehr groß“ */
	warnGb: number;
	excludeLnk: boolean;
	aclDepth: number;
	scheduleEnabled: boolean;
	scheduleHour: number;
}

export async function loadScanSettings(): Promise<ScanSettings> {
	const rules = mergeRules(await getSetting<unknown>('scan.rules', null));
	const schedule = await getSetting<unknown>('scan.schedule', null);
	const hour = scheduleHour(schedule);
	return {
		targetPrefixLength: rules.targetPrefixLength,
		localPrefixLength: rules.localPrefixLength,
		maxLocalPath: rules.maxLocalPath,
		warnGb: Math.round((rules.warnBytes / GIB) * 10) / 10,
		excludeLnk: rules.excludeLnk,
		aclDepth: aclDepth(await getSetting<unknown>('scan.acl', null)),
		scheduleEnabled: hour !== null,
		scheduleHour: hour ?? scheduleHour({ hour: (schedule as { hour?: unknown } | null)?.hour }) ?? 2
	};
}

const FIELDS: {
	key: keyof ScanSettings;
	label: string;
	min: number;
	max: number;
	integer: boolean;
}[] = [
	{
		key: 'targetPrefixLength',
		label: 'Angenommene Länge des Zielpfads',
		min: 1,
		max: 399,
		integer: true
	},
	{
		key: 'localPrefixLength',
		label: 'Angenommene Länge des lokalen Pfads',
		min: 1,
		max: 254,
		integer: true
	},
	{ key: 'maxLocalPath', label: 'Warnung ab lokaler Pfadlänge', min: 100, max: 400, integer: true },
	{ key: 'warnGb', label: 'Sehr große Datei ab', min: 0.1, max: 249, integer: false },
	{ key: 'aclDepth', label: 'Ordnertiefe für Berechtigungen', min: 0, max: 10, integer: true },
	{ key: 'scheduleHour', label: 'Uhrzeit des täglichen Scans', min: 0, max: 23, integer: true }
];

/** Liest das Formular; ungültige Werte ergeben eine Meldung je Feld. */
export function parseScanSettings(form: FormData): {
	values: ScanSettings;
	errors: Record<string, string>;
} {
	const errors: Record<string, string> = {};
	const values = {
		excludeLnk: form.get('excludeLnk') === '1',
		scheduleEnabled: form.get('scheduleEnabled') === '1'
	} as ScanSettings;
	for (const f of FIELDS) {
		const raw = String(form.get(f.key) ?? '')
			.trim()
			.replace(',', '.');
		const n = Number(raw);
		if (
			raw === '' ||
			!Number.isFinite(n) ||
			n < f.min ||
			n > f.max ||
			(f.integer && !Number.isInteger(n))
		) {
			errors[f.key] =
				`${f.label}: bitte eine ${f.integer ? 'ganze ' : ''}Zahl von ${f.min} bis ${f.max} angeben.`;
		}
		(values[f.key] as number) = n;
	}
	return { values, errors };
}

export async function saveScanSettings(v: ScanSettings, accountId: string): Promise<void> {
	await setSetting(
		'scan.rules',
		{
			maxTargetPath: DEFAULT_RULES.maxTargetPath,
			blockBytes: DEFAULT_RULES.blockBytes,
			targetPrefixLength: v.targetPrefixLength,
			localPrefixLength: v.localPrefixLength,
			maxLocalPath: v.maxLocalPath,
			warnBytes: Math.round(v.warnGb * GIB),
			excludeLnk: v.excludeLnk
		},
		accountId
	);
	await setSetting('scan.acl', { depth: v.aclDepth }, accountId);
	await setSetting(
		'scan.schedule',
		{ enabled: v.scheduleEnabled, hour: v.scheduleHour },
		accountId
	);
}
