import { areasOverview } from '#lib/server/area-release.ts';
import { flowNumbers, itNextStep } from '#lib/server/next-step.ts';
import { kpis, scanState } from '#lib/server/report.ts';
import { scanStatus } from '#lib/server/scan/queue.ts';
import { loadStorage } from '#lib/server/storage.ts';
import { listWaves } from '#lib/server/waves.ts';
import { FORECAST_PHASES, historyPoints } from '#lib/storage.ts';

export async function load() {
	const [state, pending, flow, areas, storage, waveList] = await Promise.all([
		scanState(),
		scanStatus(),
		flowNumbers(),
		areasOverview(),
		loadStorage(),
		listWaves()
	]);
	const planned = waveList.waves.filter((w) => FORECAST_PHASES.includes(w.phase));
	return {
		storage: {
			...storage.state,
			error: storage.status.error,
			/** Verlauf des belegten Speichers für die Kurve */
			history: historyPoints(storage.samples, storage.state.quotaBytes),
			historyFrom: storage.samples[0]?.date ?? null,
			/** Bedarf aller Wellen, die noch nicht kopiert sind */
			plannedBytes: planned.reduce((n, w) => n + Number(w.forecastBytes), 0),
			plannedWaves: planned.length
		},
		areas,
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
