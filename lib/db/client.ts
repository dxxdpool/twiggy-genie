import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

// Services accept this type, so the app can pass Neon and tests can pass an in-memory Postgres.
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

function connect() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is missing. Copy .env.example to .env.local and fill it in.");
  }
  const pool = new Pool({ connectionString, max: 5 });
  // Neon closes idle connections. Without a listener, that would crash the process.
  pool.on("error", (error) => console.error("Idle database connection closed:", error.message));
  return { db: drizzle({ client: pool, schema }), pool };
}

// Kept on globalThis so hot reload in development reuses one pool.
const cache = globalThis as unknown as { twiggy?: ReturnType<typeof connect> };

export function getDb(): Db {
  cache.twiggy ??= connect();
  return cache.twiggy.db;
}

export async function closeDb() {
  await cache.twiggy?.pool.end();
  cache.twiggy = undefined;
}
