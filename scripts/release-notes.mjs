// Liest den Abschnitt einer Version aus CHANGELOG.md.
// node scripts/release-notes.mjs 0.1.0          → Stichpunkte
// node scripts/release-notes.mjs 0.1.0 --titel  → kurzer Titel aus der Überschrift
import { readFileSync } from 'node:fs';

const [version, flag] = process.argv.slice(2);
const lines = readFileSync('CHANGELOG.md', 'utf8').split('\n');
const start = lines.findIndex((l) => l.startsWith(`## ${version} `));
if (start < 0) {
	console.error(`Version ${version} fehlt in CHANGELOG.md`);
	process.exit(1);
}
if (flag === '--titel') {
	console.log(lines[start].split(' · ').slice(2).join(' · ').trim() || version);
} else {
	const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
	console.log(
		lines
			.slice(start + 1, end < 0 ? undefined : end)
			.join('\n')
			.trim()
	);
}
