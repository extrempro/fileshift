/**
 * Hinweisbox auf den Seiten der IT: was hier zu tun ist, woran man „fertig“ erkennt
 * und wohin es danach geht. Reine Texte ohne Server-Abhängigkeiten.
 */
export type ItPage =
	| 'quellen'
	| 'pruefbericht'
	| 'berechtigungen'
	| 'einrichten'
	| 'rueckfragen'
	| 'teams'
	| 'export'
	| 'areaExport'
	| 'areaReports';

/** Wohin „Danach“ führt; die Seite baut daraus die Adresse. `area` ist die Seite des Bereichs. */
export type ItTarget =
	'overview' | 'pruefbericht' | 'berechtigungen' | 'einrichten' | 'teams' | 'area';

export interface ItGuide {
	task: string;
	doneWhen: string;
	then: string;
	target: ItTarget;
	targetLabel: string;
}

export const IT_GUIDE: Record<ItPage, ItGuide> = {
	quellen: {
		task: 'Trag die Freigaben der NAS ein, die umziehen sollen, und starte den Scan.',
		doneWhen: 'Jede Freigabe ist eingetragen und der Scan ist durchgelaufen.',
		then: 'Sieh dir an, was der Scan gefunden hat.',
		target: 'pruefbericht',
		targetLabel: 'Zum Prüfbericht'
	},
	pruefbericht: {
		task: 'Verschaff dir einen Überblick, was vor dem Umzug auffällt. Die Blocker beheben später die Bereiche selbst, in Schritt 2 ihrer Ansicht.',
		doneWhen:
			'Du weißt, wo die Blocker liegen. Erledigen musst du hier nichts, bevor du Bereiche einrichtest.',
		then: 'Sieh nach, wer bisher worauf Zugriff hat.',
		target: 'berechtigungen',
		targetLabel: 'Zu den Berechtigungen'
	},
	berechtigungen: {
		task: 'Hier schlägst du nach, wer bisher worauf Zugriff hat. Daraus entstehen die Vorschläge für Teams und Mitglieder.',
		doneWhen: 'Auf dieser Seite ist nichts zu erledigen.',
		then: 'Mach aus den Ordnern Bereiche.',
		target: 'einrichten',
		targetLabel: 'Bereiche einrichten'
	},
	einrichten: {
		task: 'Hake links an, was zusammengehört, und mach rechts daraus einen Bereich. Dort legst du auch fest, was aus jedem Ordner wird.',
		doneWhen:
			'Kein Ordner steht mehr „ohne Bereich“ da, und jeder Bereich zeigt rechts die Vorschau, die du willst.',
		then: 'Trag bei jedem Bereich die Verantwortlichen und die Frist ein. Die Übersicht zeigt, wo das noch fehlt.',
		target: 'overview',
		targetLabel: 'Zur Übersicht'
	},
	rueckfragen: {
		task: 'Beantworte die Fragen und Änderungswünsche der Bereiche. Solange eine Rückfrage offen ist, kommt der Bereich nicht weiter.',
		doneWhen: 'Unter „Offen“ steht nichts mehr.',
		then: 'Sieh in der Übersicht nach, was sonst bei dir liegt.',
		target: 'overview',
		targetLabel: 'Zur Übersicht'
	},
	teams: {
		task: 'Leg für die freigegebenen Bereiche Teams, Kanäle und Archive an. Fang mit einem einzelnen Team an und prüf es in Teams.',
		doneWhen:
			'Alle Ziele der freigegebenen Bereiche sind angelegt. Die Bereiche stehen dann auf „Kopieren“.',
		then: 'Trag beim Bereich den Tag des Umzugs ein und lade dort die Liste für Migration Manager.',
		target: 'overview',
		targetLabel: 'Zur Übersicht'
	},
	export: {
		task: 'Nur nötig, wenn mehrere Bereiche am selben Tag umziehen: Wähl sie aus und lade eine gemeinsame Datei für Migration Manager.',
		doneWhen: 'Die Datei ist in Migration Manager hochgeladen und die erste Kopie läuft.',
		then: 'Setz bei jedem dieser Bereiche den Stand auf „Ruhephase“.',
		target: 'overview',
		targetLabel: 'Zur Übersicht'
	},
	areaExport: {
		task: 'Prüf die Zeilen, lade die Datei herunter und lade sie in Migration Manager unter „Massen-Upload“ hoch. Starte dort die erste Kopie. Für den ersten Download darf der Scan höchstens einen Tag alt sein.',
		doneWhen: 'Die erste Kopie läuft in Migration Manager.',
		then: 'Setz beim Bereich den Stand auf „Ruhephase“.',
		target: 'area',
		targetLabel: 'Zurück zum Bereich'
	},
	areaReports: {
		task: 'Lade nach jedem Lauf die Berichte aus Migration Manager hoch und geh die Fehler durch.',
		doneWhen: 'Der Abgleich zeigt für jeden Ordner, dass alles angekommen ist.',
		then: 'Setz beim Bereich den Stand weiter: am Tag des Umzugs nach dem Schreibschutz auf „Tag des Umzugs“, am Ende auf „abgeschlossen“.',
		target: 'area',
		targetLabel: 'Zurück zum Bereich'
	}
};
