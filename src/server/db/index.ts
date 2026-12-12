import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

function createDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
  const client = postgres(url, { max: 10 });
  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;

// One pool per server process; survives hot reloads in development.
const globalForDb = globalThis as unknown as { gerstayDb?: Db };

/** Lazily connects, so importing this module never needs a database (e.g. at build time). */
export function getDb(): Db {
  globalForDb.gerstayDb ??= createDb();
  return globalForDb.gerstayDb;
}
