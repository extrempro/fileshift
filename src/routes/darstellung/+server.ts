import { redirect } from '@sveltejs/kit';
import { safeReturnTo } from '#lib/server/auth/entra.ts';

const ALLOWED = new Set(['auto', 'hell', 'dunkel']);

/** Hell, Dunkel oder Automatisch – gemerkt je Browser. */
export async function POST({ request, cookies }) {
	const form = await request.formData();
	const value = String(form.get('darstellung') ?? 'auto');
	cookies.set('fileshift-darstellung', ALLOWED.has(value) ? value : 'auto', {
		path: '/',
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
		maxAge: 60 * 60 * 24 * 365
	});
	redirect(303, safeReturnTo(String(form.get('ziel') ?? '/')));
}
