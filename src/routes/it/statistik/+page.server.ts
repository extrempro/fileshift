import { loadTrend, projectStats, saveSnapshot } from '#lib/server/stats.ts';

/** Statistik über das ganze Projekt. Die Seite liegt unter /it und ist damit nur für die IT. */
export async function load() {
	const stats = await projectStats();
	// Der Stand von heute gehört in den Verlauf, auch wenn der Worker gerade nicht läuft
	if (stats) await saveSnapshot(stats);
	return { stats, trend: stats ? await loadTrend() : [] };
}
