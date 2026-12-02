/**
 * Verbindung zur Datenbank. Wird von Anwendung und Worker genutzt.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.ts';

const url = process.env.DATABASE_URL;

function connect() {
	if (!url) throw new Error('DATABASE_URL ist nicht gesetzt');
	const client = postgres(url, {
		max: Number(process.env.DATABASE_POOL ?? 10),
		onnotice: () => {}
	});
	return { client, db: drizzle(client, { schema }) };
}

let conn: ReturnType<typeof connect> | null = null;

/** Verbindung erst beim ersten Zugriff aufbauen (Bauen ohne Datenbank möglich). */
export function getDb() {
	conn ??= connect();
	return conn.db;
}

export async function closeDb() {
	if (conn) await conn.client.end({ timeout: 5 });
	conn = null;
}

export type Db = ReturnType<typeof getDb>;
