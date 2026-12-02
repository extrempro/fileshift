import { defineConfig } from 'drizzle-kit';

export default defineConfig({
	schema: './src/lib/server/db/schema.ts',
	out: './drizzle',
	dialect: 'postgresql',
	// Nur für drizzle-kit generate nötig, das keine Verbindung aufbaut.
	dbCredentials: { url: process.env.DATABASE_URL ?? 'postgres://localhost/fileshift' },
	strict: true,
	verbose: true
});
