import { error, json } from '@sveltejs/kit';
import { canSeeIt } from '#lib/server/auth/access.ts';
import { scanStatus } from '#lib/server/scan/queue.ts';
import type { RequestHandler } from './$types';

/** Stand des Scans für die Fortschrittsanzeige. Nur IT (zusätzlich zur zentralen Prüfung für /it). */
export const GET: RequestHandler = async ({ locals }) => {
	if (!canSeeIt(locals.principal)) error(403, 'Kein Zugriff');
	return json(await scanStatus(), { headers: { 'Cache-Control': 'no-store' } });
};
