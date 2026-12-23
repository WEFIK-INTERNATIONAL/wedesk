// npm run db:migrate: brings the database at DATABASE_URL up to date. Safe to run again.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { MIGRATIONS, poolConfig } from "../src/lib/db/index.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Put it in .env.local first (see SETUP.md).\nWithout it WeDesk uses its built-in database, which updates itself.");
  process.exit(1);
}

const pool = new Pool(poolConfig(url));
try {
  await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS });
  console.log("Database is up to date.");
} catch (e) {
  const why = (e as { cause?: Error }).cause ?? (e as Error);
  console.error(`Could not update the database: ${why.message}`);
  if (/self-signed certificate/.test(why.message)) console.error("Add your provider's certificate as DATABASE_CA. SETUP.md shows where to find it.");
  process.exitCode = 1;
} finally {
  await pool.end();
}
