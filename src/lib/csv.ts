/** Kleiner CSV-Leser (RFC 4180): Anführungszeichen, Kommas und Zeilenumbrüche in Feldern. */

/** Trennzeichen aus der Kopfzeile: Komma oder Semikolon, je nachdem, was öfter vorkommt. */
export function detectDelimiter(text: string): ',' | ';' {
	const head = text.slice(0, text.search(/\r?\n/) === -1 ? 2000 : text.search(/\r?\n/));
	return (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ';' : ',';
}

/** Zerlegt CSV in Zeilen und Felder. Leere Zeilen entfallen. */
export function parseCsv(input: string, delimiter: ',' | ';' = detectDelimiter(input)): string[][] {
	// Das NUL-Zeichen nimmt die Datenbank nicht an; in einem Bericht hat es keine Bedeutung
	const text = (input.charCodeAt(0) === 0xfeff ? input.slice(1) : input).replaceAll('\0', '');
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	const endField = () => {
		row.push(field);
		field = '';
	};
	const endRow = () => {
		endField();
		if (row.length > 1 || row[0] !== '') rows.push(row);
		row = [];
	};
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c === '"') {
				if (text[i + 1] === '"') {
					field += '"';
					i++;
				} else quoted = false;
			} else field += c;
		} else if (c === '"' && field === '') quoted = true;
		else if (c === delimiter) endField();
		else if (c === '\n') endRow();
		else if (c === '\r') {
			if (text[i + 1] === '\n') i++;
			endRow();
		} else field += c;
	}
	if (field !== '' || row.length > 0) endRow();
	return rows;
}

/** Zeilen als Objekte: Spaltennamen in Kleinbuchstaben, ohne Leerraum am Rand. */
export function csvRecords(input: string): { columns: string[]; rows: Record<string, string>[] } {
	const [head, ...body] = parseCsv(input);
	if (!head) return { columns: [], rows: [] };
	const columns = head.map((h) => h.trim().toLowerCase());
	return {
		columns,
		rows: body.map((cells) =>
			Object.fromEntries(columns.map((name, i) => [name, (cells[i] ?? '').trim()]))
		)
	};
}
