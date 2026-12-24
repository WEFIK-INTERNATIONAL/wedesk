// npm run db:migrate: brings the database at DATABASE_URL up to date. Safe to run again.
// Vercel runs it before every build (vercel.json), so a new version never meets old tables.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { MIGRATIONS, poolConfig } from "../src/lib/db/index.ts";
import { databaseProblem, reason } from "../src/lib/health.ts";

const url = process.env.DATABASE_URL;
if (!url && process.env.VERCEL) {
  console.log("DATABASE_URL is not set yet, so there are no tables to update. See SETUP.md.");
  process.exit(0);
}
if (!url) {
  console.error("DATABASE_URL is not set. Put it in .env.local first (see SETUP.md).\nWithout it WeDesk uses its built-in database, which updates itself.");
  process.exit(1);
}

let pool: Pool | undefined;
try {
  pool = new Pool(poolConfig(url));
  await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS });
  console.log("Database is up to date.");
} catch (e) {
  console.error(`Could not update the database.\n${databaseProblem(e)}\n(${reason(e)})`);
  process.exitCode = 1;
} finally {
  await pool?.end();
}
