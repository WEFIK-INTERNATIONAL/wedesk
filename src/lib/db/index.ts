import { mkdirSync } from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { checkEnv } from "../env.ts";
import * as schema from "./schema.ts";
import { SUPABASE_CA } from "./supabase-ca.ts";

export * from "./schema.ts";
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const MIGRATIONS = path.join(process.cwd(), "drizzle");

export function poolConfig(raw: string) {
  const url = new URL(raw);
  // `sslmode` in the address would override the ssl option below, and its meaning has changed
  // between versions of pg. So it is taken out and decided here: always encrypted and verified,
  // except on this machine or when switched off by name.
  const mode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  // Forgives a certificate pasted the way an env file writes it: in quotes, with \n spelled out.
  const ca = process.env.DATABASE_CA?.replaceAll("\\n", "\n").replaceAll('"', "") || (/\.supabase\.com?$/.test(url.hostname) ? SUPABASE_CA : undefined);
  return {
    connectionString: url.toString(),
    ssl: local || mode === "disable" ? false : { ca, rejectUnauthorized: true },
    // Vercel runs many copies of the app side by side and the database counts connections, not copies.
    max: process.env.VERCEL ? 2 : 10,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  };
}

async function open(): Promise<Db> {
  checkEnv();
  if (process.env.DATABASE_URL) {
    const [{ drizzle }, { Pool }] = await Promise.all([import("drizzle-orm/node-postgres"), import("pg")]);
    const pool = new Pool(poolConfig(process.env.DATABASE_URL));
    pool.on("error", (e) => console.error("Idle database connection failed:", e.message));
    return drizzle(pool, { schema, casing: "snake_case" });
  }
  // No address given: a real Postgres that runs inside this process and lives in one folder.
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  const dir = process.env.PGLITE_DIR ?? path.join(process.env.DATA_DIR ?? ".data", "db");
  if (!dir.startsWith("memory://")) mkdirSync(dir, { recursive: true });
  const db = drizzle(new PGlite(dir), { schema, casing: "snake_case" });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db;
}

// Kept on globalThis so hot reloading in development does not open a second copy.
const shared = globalThis as typeof globalThis & { __wedeskDb?: Promise<Db> };

export const getDb = () =>
  (shared.__wedeskDb ??= open().catch((e) => {
    shared.__wedeskDb = undefined; // try again on the next request
    throw e;
  }));
