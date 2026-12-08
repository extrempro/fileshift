import { flowNumbers, itNextStep } from '#lib/server/next-step.ts';
import { kpis, scanState } from '#lib/server/report.ts';
import { scanStatus } from '#lib/server/scan/queue.ts';
import { loadStorage } from '#lib/server/storage.ts';
import { sharedTeams } from '#lib/server/mappings.ts';
import { listMoves } from '#lib/server/move.ts';
import { looseFiles } from '#lib/server/loose-files.ts';
import { dueText } from '#lib/move.ts';
import { isWorkFilter, matchesFilter, WORK_FILTERS } from '#lib/stations.ts';
import { FORECAST_PHASES, historyPoints } from '#lib/storage.ts';

export async function load({ url }) {
	const [state, pending, flow, storage, areas, shared, loose] = await Promise.all([
		scanState(),
		scanStatus(),
		flowNumbers(),
		loadStorage(),
		listMoves(),
		sharedTeams(),
		looseFiles()
	]);
	const planned = areas.filter((a) => FORECAST_PHASES.includes(a.phase));
	// Arbeitsliste: wer ist dran, was ist überfällig
	const wanted = url.searchParams.get('zeige');
	const filter = isWorkFilter(wanted) ? wanted : 'all';
	const rows = areas.map((a) => ({ ...a, overdue: dueText(a).kind === 'overdue' }));
	const match = (f: typeof filter) =>
		rows.filter((a) => matchesFilter(f, { who: a.status.who, overdue: a.overdue }));
	return {
		storage: {
			...storage.state,
			error: storage.status.error,
			/** Verlauf des belegten Speichers für die Kurve */
			history: historyPoints(storage.samples, storage.state.quotaBytes),
			historyFrom: storage.samples[0]?.date ?? null,
			/** Bedarf aller Bereiche, die noch nicht kopiert sind */
			plannedBytes: planned.reduce((n, w) => n + Number(w.forecastBytes), 0),
			plannedAreas: planned.length
		},
		loose,
		areas: match(filter),
		filter,
		filters: WORK_FILTERS.map((f) => ({ ...f, count: match(f.key).length })),
		/** Ziele, die sich noch mehrere Bereiche teilen: müssen neu zugeordnet werden */
		shared,
		flow,
		next: itNextStep(flow),
		status: pending,
		scan: state.latest
			? {
					startedAt: state.latest.startedAt,
					stats: state.latest.stats as { files?: number; bytes?: string },
					numbers: await kpis(state.latest.id)
				}
			: null
	};
}
