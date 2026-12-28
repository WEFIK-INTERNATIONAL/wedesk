// npm run db:migrate: brings the database at DATABASE_URL up to date. Safe to run again.
// Vercel runs it before every build (vercel.json), so a new version never meets old tables.
import { setTimeout as wait } from "node:timers/promises";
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

async function update(address: string) {
  const pool = new Pool(poolConfig(address));
  try {
    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS });
  } finally {
    await pool.end();
  }
}

for (let left = 5; ; left--) {
  try {
    await update(url);
    console.log("Database is up to date.");
    break;
  } catch (e) {
    const advice = databaseProblem(e);
    // Supabase's pooler may still refuse a new password for some seconds after it was changed.
    if (left && advice.includes("password")) {
      console.log("The database refused the login. Trying again in 5 seconds.");
      await wait(5000);
      continue;
    }
    console.error(`Could not update the database.\n${advice}\n(${reason(e)})`);
    process.exitCode = 1;
    break;
  }
}
