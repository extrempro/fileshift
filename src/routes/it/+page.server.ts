import { areasOverview } from '#lib/server/area-release.ts';
import { flowNumbers, itNextStep } from '#lib/server/next-step.ts';
import { kpis, scanState } from '#lib/server/report.ts';
import { scanStatus } from '#lib/server/scan/queue.ts';

export async function load() {
	const [state, pending, flow, areas] = await Promise.all([
		scanState(),
		scanStatus(),
		flowNumbers(),
		areasOverview()
	]);
	return {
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
