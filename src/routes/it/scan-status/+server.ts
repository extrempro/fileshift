import { json } from '@sveltejs/kit';
import { scanStatus } from '#lib/server/scan/queue.ts';

/** Stand des Scans für die Fortschrittsanzeige. Zugriff: zentrale Prüfung für /it. */
export async function GET() {
	return json(await scanStatus(), { headers: { 'Cache-Control': 'no-store' } });
}
