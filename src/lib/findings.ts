/**
 * Beschriftungen und Erklärungen zu den Prüfregeln, für Oberfläche und Export.
 * Keine Server-Abhängigkeiten.
 */

export type Category = 'len' | 'name' | 'size' | 'link' | 'type' | 'access' | 'auto';

export const CATEGORIES: { id: Category; label: string }[] = [
	{ id: 'len', label: 'Pfadlänge' },
	{ id: 'name', label: 'Zeichen & Namen' },
	{ id: 'size', label: 'Dateigröße' },
	{ id: 'link', label: 'Verknüpfungen' },
	{ id: 'type', label: 'Dateitypen' },
	{ id: 'access', label: 'Nicht lesbar' },
	{ id: 'auto', label: 'Ausgeschlossen' }
];

export interface RuleInfo {
	category: Category;
	label: string;
	problem: string;
	fix: string;
}

export const RULES: Record<string, RuleInfo> = {
	path_length: {
		category: 'len',
		label: 'Pfad zu lang',
		problem: 'Der Pfad wird am Ziel länger als 400 Zeichen. SharePoint lehnt die Datei ab.',
		fix: 'Ordnerebenen zusammenfassen oder lange Ordnernamen kürzen – oder im Mapping einen flacheren Zielort wählen.'
	},
	local_path_length: {
		category: 'len',
		label: 'Lokaler Sync-Pfad lang',
		problem:
			'Wird die Bibliothek mit OneDrive synchronisiert, wird der Pfad auf dem PC sehr lang. Office-Programme können die Datei dann evtl. nicht öffnen.',
		fix: 'Ordnernamen kürzen oder flacher ablegen. Kein Hindernis für den Umzug.'
	},
	invalid_char: {
		category: 'name',
		label: 'Unzulässiges Zeichen',
		problem:
			'Der Name enthält ein Zeichen, das in SharePoint nicht erlaubt ist (" * : < > ? / \\ |).',
		fix: 'Umbenennen und das Zeichen ersetzen, zum Beispiel durch einen Bindestrich.'
	},
	leading_trailing_space: {
		category: 'name',
		label: 'Leerzeichen am Anfang oder Ende',
		problem: 'Der Name beginnt oder endet mit einem Leerzeichen.',
		fix: 'Umbenennen und das Leerzeichen entfernen.'
	},
	reserved_name: {
		category: 'name',
		label: 'Reservierter Name',
		problem: 'Der Name ist in SharePoint reserviert und wird abgelehnt.',
		fix: 'Umbenennen, zum Beispiel mit einem Zusatz.'
	},
	nfd_name: {
		category: 'name',
		label: 'Mac-Schreibweise',
		problem:
			'Der Name nutzt die Mac-Schreibweise für Umlaute oder Akzente (zerlegte Zeichen). Das kann Duplikate oder Fehler erzeugen.',
		fix: 'Umbenennen (Namen neu eintippen) oder beim Export automatisch umwandeln lassen.'
	},
	too_large: {
		category: 'size',
		label: 'Datei zu groß',
		problem: 'Die Datei ist größer als 250 GB und kann nicht nach SharePoint migriert werden.',
		fix: 'Auf der NAS belassen (Sonderdaten) oder löschen.'
	},
	very_large: {
		category: 'size',
		label: 'Sehr große Datei',
		problem:
			'Sehr große Dateien lassen sich schlecht synchronisieren und belegen viel Speicher im Tenant.',
		fix: 'Mit dem Bereich klären, ob die Datei in Teams gebraucht wird.'
	},
	excel_links: {
		category: 'link',
		label: 'Excel-Verknüpfung',
		problem:
			'Die Arbeitsmappe verweist auf andere Dateien über einen Laufwerks- oder Netzwerkpfad. Solche Verknüpfungen werden beim Umzug nicht umgeschrieben und zeigen danach ins Leere.',
		fix: 'Vorher nichts tun. Nach dem Umzug die Verknüpfung in Excel unter „Daten › Verknüpfungen bearbeiten“ auf den neuen Ort setzen.'
	},
	type_access: {
		category: 'type',
		label: 'Access-Datenbank',
		problem:
			'Access-Datenbanken lassen sich aus SharePoint heraus nicht sinnvoll von mehreren Personen nutzen.',
		fix: 'Mit dem Bereich klären: auf der NAS lassen oder in eine Liste bzw. App überführen.'
	},
	type_pst: {
		category: 'type',
		label: 'Outlook-Datendatei',
		problem: 'PST-Dateien gehören nicht in SharePoint.',
		fix: 'In das Postfach-Archiv importieren oder auf der NAS belassen.'
	},
	type_onenote: {
		category: 'type',
		label: 'OneNote-Abschnitt',
		problem:
			'OneNote-Notizbücher als Ordner funktionieren nach einer einfachen Kopie nicht zuverlässig.',
		fix: 'Notizbuch getrennt umziehen (in OneNote öffnen und neu ablegen).'
	},
	type_cad: {
		category: 'type',
		label: 'CAD-Datei',
		problem:
			'CAD-Dateien verweisen oft auf andere Dateien. Solche Verweise werden nicht umgeschrieben.',
		fix: 'Mit dem Bereich prüfen, ob die Projekte externe Referenzen nutzen.'
	},
	type_executable: {
		category: 'type',
		label: 'Programm oder Skript',
		problem: 'Programme und Skripte lassen sich aus SharePoint heraus nicht wie gewohnt starten.',
		fix: 'Einzeln prüfen: archivieren, auf der NAS belassen oder löschen.'
	},
	unreadable: {
		category: 'access',
		label: 'Nicht lesbar',
		problem:
			'Das Dienstkonto kann den Ordner oder die Datei nicht lesen. Der Inhalt fehlt im Scan und würde auch nicht migriert.',
		fix: 'Dem Lese-Dienstkonto auf der NAS Leserechte geben.'
	},
	excluded_system_dir: {
		category: 'auto',
		label: 'Systemordner der NAS',
		problem: 'Systemordner der Synology (Vorschaubilder, Papierkorb). Für SharePoint ohne Nutzen.',
		fix: 'Wird automatisch nicht migriert.'
	},
	excluded_windows: {
		category: 'auto',
		label: 'Windows-Systemdateien',
		problem: 'Systemdateien von Windows (Thumbs.db, desktop.ini).',
		fix: 'Werden automatisch nicht migriert.'
	},
	excluded_mac: {
		category: 'auto',
		label: 'Mac-Systemdateien',
		problem: 'Systemdateien von macOS (.DS_Store, ._-Dateien).',
		fix: 'Werden automatisch nicht migriert.'
	},
	excluded_temp: {
		category: 'auto',
		label: 'Temporäre Dateien',
		problem: 'Temporäre Dateien (~$…, .tmp).',
		fix: 'Werden automatisch nicht migriert.'
	},
	excluded_shortcut: {
		category: 'auto',
		label: 'Verknüpfungen',
		problem: 'Verknüpfungen (.lnk) zeigen nach dem Umzug ins Leere.',
		fix: 'Werden automatisch nicht migriert. In Teams stattdessen einen Link anheften.'
	}
};

export const SEVERITY_LABEL: Record<string, string> = {
	blocker: 'Blocker',
	warning: 'Warnung',
	excluded: 'Ausgeschlossen'
};

export function ruleInfo(rule: string): RuleInfo {
	return RULES[rule] ?? { category: 'name', label: rule, problem: '', fix: '' };
}

export function rulesOfCategory(category: string): string[] {
	return Object.entries(RULES)
		.filter(([, info]) => info.category === category)
		.map(([rule]) => rule);
}

/** Größe in lesbarer Form, z. B. „3,4 TB“. */
export function formatBytes(bytes: number | string | bigint): string {
	let n = Number(bytes);
	const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
	let i = 0;
	while (n >= 1024 && i < units.length - 1) {
		n /= 1024;
		i++;
	}
	const digits = i === 0 || n >= 100 ? 0 : 1;
	return `${n.toLocaleString('de-DE', { maximumFractionDigits: digits })} ${units[i]}`;
}

export function formatNumber(n: number): string {
	return n.toLocaleString('de-DE');
}

/**
 * Texte für die Bereichsansicht (Schritt „Dateien bereinigen“): ohne Fachbegriffe,
 * aus Sicht der Menschen, die mit den Dateien arbeiten.
 */
export interface AreaRuleText {
	title: string;
	why: string;
	how: string;
}

export const AREA_RULES: Record<string, AreaRuleText> = {
	path_length: {
		title: 'Ordner und Namen zu lang',
		why: 'Die Namen aller Ordner auf dem Weg zur Datei und der Dateiname zusammen sind hier länger, als Teams erlaubt. Diese Dateien können so nicht umziehen.',
		how: 'Kürze lange Ordnernamen oder den Dateinamen. Oft reicht es, einen Ordner weit oben umzubenennen. Bitte nichts verschieben.'
	},
	local_path_length: {
		title: 'Lange Namen, die später am PC stören können',
		why: 'Diese Dateien ziehen um. Wer sie später aus Teams auf den eigenen PC holt, kann sie wegen der langen Namen aber vielleicht nicht in Word oder Excel öffnen.',
		how: 'Wenn ihr die Dateien oft braucht: Ordnernamen oder Dateinamen kürzen. Sonst kannst du das so lassen.'
	},
	invalid_char: {
		title: 'Zeichen im Namen, die Teams nicht erlaubt',
		why: 'Im Namen steht ein Zeichen, das Teams nicht annimmt, zum Beispiel : ? * " < > |. Diese Dateien können nicht umziehen.',
		how: 'Benenne die Datei oder den Ordner um und ersetze das Zeichen, zum Beispiel durch einen Bindestrich.'
	},
	leading_trailing_space: {
		title: 'Leerzeichen am Anfang oder Ende des Namens',
		why: 'Der Name beginnt oder endet mit einem Leerzeichen. Das nimmt Teams nicht an.',
		how: 'Benenne die Datei oder den Ordner um und lösche das Leerzeichen.'
	},
	reserved_name: {
		title: 'Namen, die Teams für sich reserviert',
		why: 'Diese Namen sind in Teams vergeben und werden abgelehnt.',
		how: 'Benenne die Datei oder den Ordner um, zum Beispiel mit einem Zusatz.'
	},
	nfd_name: {
		title: 'Umlaute in Mac-Schreibweise',
		why: 'Diese Namen wurden an einem Mac vergeben. Umlaute und Akzente sind darin anders gespeichert; das kann nach dem Umzug zu doppelten Dateien führen.',
		how: 'Meist musst du nichts tun. Wer vorbeugen mag, tippt den Namen an einem Windows-PC einmal neu ein. Taucht nach dem Umzug eine Datei doppelt auf, sag der IT Bescheid.'
	},
	excel_links: {
		title: 'Excel-Dateien mit Verknüpfungen zu anderen Dateien',
		why: 'Diese Excel-Dateien holen Werte aus anderen Dateien auf dem Laufwerk. Nach dem Umzug finden sie diese Dateien nicht mehr.',
		how: 'Vorher musst du nichts tun. Nach dem Umzug öffnest du die Datei und zeigst Excel im Menü „Daten“ bei den Verknüpfungen, wo die andere Datei jetzt liegt. Die Liste hilft dir, nichts zu vergessen.'
	}
};

/** Arten, die der Bereich in Schritt 2 selbst bereinigt, in dieser Reihenfolge. */
export const AREA_RULE_ORDER = Object.keys(AREA_RULES);

const BAD_CHARS = /["*:<>?\\|-]/g;

/** Hinweis zu einem einzelnen Fund, z. B. ein Namensvorschlag. Leer, wenn es keinen gibt. */
export function areaHint(rule: string, path: string, details: unknown): string {
	const d = (details ?? {}) as { total?: number };
	const name = path.split('/').pop() ?? path;
	if (rule === 'path_length' && typeof d.total === 'number' && d.total > 400) {
		return `${d.total - 400} Zeichen zu lang`;
	}
	if (rule === 'invalid_char') {
		const better = name.replace(BAD_CHARS, '-').trim();
		return better && better !== name ? `Vorschlag: „${better}“` : '';
	}
	if (rule === 'leading_trailing_space') return `Vorschlag: „${name.trim()}“`;
	return '';
}

/**
 * Schritt „Alte Daten und Sonderfälle“: Dateien, über die der Bereich entscheidet
 * (docs/spec.md, Abschnitt 12).
 */
export type SpecialDecision = 'move' | 'move_rework' | 'keep_nas' | 'delete';

export const SPECIAL_DECISION_ORDER: SpecialDecision[] = [
	'move',
	'move_rework',
	'keep_nas',
	'delete'
];

/** So heißt die neue Ablage für Dateien, die nicht nach Teams umziehen, solange die IT keinen Namen einträgt. */
export const SHARE_NAME_DEFAULT = 'Ablage außerhalb von Teams';
export const MAX_SHARE_NAME = 60;

export const SPECIAL_DECISIONS: Record<SpecialDecision, { label: string; meaning: string }> = {
	move: { label: 'Zieht mit um', meaning: 'Die Dateien kommen mit an den neuen Ort in Teams.' },
	move_rework: {
		label: 'Zieht mit um, danach ist etwas zu tun',
		meaning:
			'Die Dateien kommen mit nach Teams. Danach richtet ihr sie am neuen Ort neu ein; die IT hilft, wenn ihr nicht weiterkommt.'
	},
	keep_nas: {
		label: `Kommt in die ${SHARE_NAME_DEFAULT}`,
		meaning:
			'Die Dateien ziehen nicht nach Teams. Sie kommen in einen eigenen Ordner eures Bereichs auf dem Speicher der IT. Wer sie dort öffnen darf, legst du unten fest.'
	},
	delete: {
		label: 'Wird nicht mehr gebraucht',
		meaning:
			'Ihr löscht die Dateien selbst auf dem Laufwerk, bevor die Ruhephase beginnt. fileshift löscht nichts. Was niemand löscht, bleibt auf dem alten Laufwerk zurück und ist weg, wenn es abgeschaltet wird.'
	}
};

/** Der Name der neuen Ablage: der Eintrag der IT oder der Standard. */
export function shareName(custom: string | null | undefined): string {
	return custom?.trim() || SHARE_NAME_DEFAULT;
}

/** Bezeichnung einer Entscheidung; die neue Ablage trägt den Namen, den die IT eingetragen hat. */
export function decisionLabel(decision: SpecialDecision, customShareName = ''): string {
	const custom = customShareName.trim();
	return decision === 'keep_nas' && custom
		? `Kommt nach „${custom}“`
		: SPECIAL_DECISIONS[decision].label;
}

export interface SpecialRuleText {
	title: string;
	why: string;
	/** Was fileshift vorschlägt */
	suggested: SpecialDecision;
	options: SpecialDecision[];
}

const ALL: SpecialDecision[] = SPECIAL_DECISION_ORDER;

export const SPECIAL_RULES: Record<string, SpecialRuleText> = {
	too_large: {
		title: 'Dateien über 250 GB',
		why: 'So große Dateien nimmt Teams nicht an. Sie können nicht mit umziehen.',
		suggested: 'keep_nas',
		options: ['keep_nas', 'delete']
	},
	very_large: {
		title: 'Sehr große Dateien',
		why: 'Diese Dateien können umziehen, brauchen aber viel Platz und lassen sich schlecht auf den PC holen. Oft sind es Videos oder Sicherungskopien.',
		suggested: 'move',
		options: ALL
	},
	type_access: {
		title: 'Access-Datenbanken',
		why: 'Aus Teams heraus können nicht mehrere Personen gleichzeitig mit einer Access-Datenbank arbeiten.',
		suggested: 'keep_nas',
		options: ALL
	},
	type_pst: {
		title: 'Alte E-Mail-Archive aus Outlook',
		why: 'Das sind Dateien mit der Endung .pst, in denen Outlook früher E-Mails abgelegt hat. In Teams lassen sie sich nicht öffnen. Braucht ihr die E-Mails noch im Postfach, bitte die IT um Hilfe.',
		suggested: 'keep_nas',
		options: ALL
	},
	type_onenote: {
		title: 'OneNote-Notizbücher',
		why: 'Notizbücher funktionieren nach einem einfachen Kopieren oft nicht mehr richtig.',
		suggested: 'move_rework',
		options: ALL
	},
	type_cad: {
		title: 'CAD-Dateien',
		why: 'Zeichnungen brauchen oft andere Dateien, die daneben liegen. Nach dem Umzug finden sie diese Dateien nicht mehr von allein.',
		suggested: 'move_rework',
		options: ALL
	},
	type_executable: {
		title: 'Programme',
		why: 'Programme lassen sich aus Teams heraus nicht wie gewohnt starten.',
		suggested: 'keep_nas',
		options: ALL
	}
};

export const SPECIAL_RULE_ORDER = Object.keys(SPECIAL_RULES);

/** Altbestand: ein ganzer Ordner, der seit Jahren kaum verändert wurde. */
export const OLD_GROUP: SpecialRuleText = {
	title: 'Alter Ordner',
	why: 'In diesem Ordner wurde seit über drei Jahren fast nichts mehr geändert. Vielleicht muss nicht alles mit nach Teams.',
	suggested: 'move',
	options: ['move', 'keep_nas', 'delete']
};
