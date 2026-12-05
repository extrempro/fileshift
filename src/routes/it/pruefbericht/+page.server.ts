import { pageNumber } from '#lib/server/request-guard.ts';
import { error, fail } from '@sveltejs/kit';
import { isItAdmin } from '#lib/server/auth/access.ts';
import { audit } from '#lib/server/audit.ts';
import {
	filterOptions,
	getFinding,
	isUuid,
	kpis,
	listFindings,
	parseFilters,
	scanState,
	setException
} from '#lib/server/report.ts';
import { requestScan, scanStatus } from '#lib/server/scan/queue.ts';

export async function load({ url, locals }) {
	const state = await scanState();
	const status = await scanStatus();
	const pending = status.state !== 'idle';
	const base = {
		isAdmin: isItAdmin(locals.principal),
		pending,
		status,
		lastFailed: state.lastFailed?.error ?? null
	};
	if (!state.latest) return { ...base, scan: null };

	const scanId = state.latest.id;
	const filters = parseFilters(url.searchParams);
	const page = pageNumber(url.searchParams.get('seite'));
	const selectedId = url.searchParams.get('fund');
	const [numbers, list, options, selected] = await Promise.all([
		kpis(scanId),
		listFindings(scanId, filters, page),
		filterOptions(scanId),
		isUuid(selectedId) ? getFinding(scanId, selectedId) : null
	]);
	return {
		...base,
		scan: {
			startedAt: state.latest.startedAt,
			stats: state.latest.stats as {
				files?: number;
				bytes?: string;
				changes?: { added: number; changed: number; deleted: number; moved: number } | null;
			}
		},
		filters,
		page,
		numbers,
		list,
		options,
		selected
	};
}

export const actions = {
	/** Scan auf Knopfdruck */
	scan: async ({ locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const result = await requestScan(locals.principal!.accountId);
		if (result === 'queued')
			await audit({ accountId: locals.principal!.accountId, action: 'scan.angefordert' });
		return {
			message: result === 'queued' ? 'Der Scan wurde gestartet.' : 'Es läuft schon ein Scan.'
		};
	},

	/** Fund als Ausnahme markieren (mit Begründung) oder die Ausnahme aufheben */
	ausnahme: async ({ request, locals }) => {
		if (!isItAdmin(locals.principal)) error(403, 'Nur für die IT-Verwaltung.');
		const form = await request.formData();
		const id = form.get('id');
		if (!isUuid(id)) error(400, 'Ungültiger Fund.');
		const clear = form.get('aufheben') === '1';
		const reason = String(form.get('grund') ?? '')
			.trim()
			.slice(0, 500);
		if (!clear && reason.length < 3) {
			return fail(400, { error: 'Bitte gib eine kurze Begründung für die Ausnahme an.' });
		}
		const before = await setException(id, clear ? null : reason, locals.principal!.accountId);
		if (!before) error(404, 'Fund nicht gefunden.');
		await audit({
			accountId: locals.principal!.accountId,
			action: clear ? 'fund.ausnahme_aufgehoben' : 'fund.ausnahme',
			objectType: 'finding',
			objectId: id,
			before,
			after: clear ? { status: 'open' } : { status: 'exception', reason }
		});
		return {
			message: clear ? 'Die Ausnahme wurde aufgehoben.' : 'Der Fund ist als Ausnahme markiert.'
		};
	}
};
