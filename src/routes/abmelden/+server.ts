import { redirect } from '@sveltejs/kit';
import { deleteSession, SESSION_COOKIE } from '#lib/server/auth/session.ts';
import { audit } from '#lib/server/audit.ts';

export async function POST({ locals, cookies }) {
	if (locals.sessionId) {
		await deleteSession(locals.sessionId);
		await audit({ accountId: locals.principal?.accountId ?? null, action: 'abmeldung' });
	}
	cookies.delete(SESSION_COOKIE, { path: '/' });
	redirect(303, '/abgemeldet');
}
