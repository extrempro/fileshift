// Typen für SvelteKit, siehe https://svelte.dev/docs/kit/types#app.d.ts
import type { Principal } from '#lib/server/auth/access.ts';

declare global {
	/** Version aus package.json, beim Bauen eingesetzt (vite.config.ts) */
	const __APP_VERSION__: string;
	namespace App {
		interface Locals {
			/** Angemeldete Person mit Rollen und Bereichen, sonst null. */
			principal: Principal | null;
			/** Kennung der Sitzung (SHA-256 des Tokens), sonst null. */
			sessionId: string | null;
			/** Gewählte Darstellung; „auto“ folgt dem System. */
			theme: 'auto' | 'hell' | 'dunkel';
		}
	}
}

export {};
