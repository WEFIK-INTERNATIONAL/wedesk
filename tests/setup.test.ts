// What somebody setting the site up by hand depends on: clear answers instead of a blank error page.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { after, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { MIGRATIONS, poolConfig } from "../src/lib/db/index.ts";
import { checkEnv, settingsProblem } from "../src/lib/env.ts";
import { databaseProblem, storageProblem } from "../src/lib/health.ts";

const before = { ...process.env };
after(() => void (process.env = before));

const LIVE = {
  NODE_ENV: "production",
  APP_URL: "https://wedesk.example",
  APP_SECRET: "a".repeat(32),
  CRON_SECRET: "b".repeat(32),
  DATABASE_URL: "postgresql://x",
  S3_ENDPOINT: "https://x",
  S3_REGION: "ap-south-1",
  S3_BUCKET: "wedesk-private",
  S3_ACCESS_KEY_ID: "x",
  S3_SECRET_ACCESS_KEY: "x",
};
const withEnv = (change: Record<string, string | undefined>) => {
  process.env = { ...LIVE, ...change } as NodeJS.ProcessEnv;
};

test("a live site names every setting that is missing or unusable, and refuses to work without them", () => {
  withEnv({});
  assert.equal(settingsProblem(), null);
  withEnv({ S3_BUCKET: undefined, APP_SECRET: "" });
  assert.match(settingsProblem()!, /APP_SECRET, S3_BUCKET/);
  assert.throws(checkEnv, /APP_SECRET, S3_BUCKET/);
  withEnv({ CRON_SECRET: "short" });
  assert.match(settingsProblem()!, /CRON_SECRET .*32/);
  for (const APP_URL of ["wedesk.example", "https://wedesk.example/s/shop", "https://"]) {
    withEnv({ APP_URL });
    assert.match(settingsProblem()!, /APP_URL/, APP_URL);
  }
  withEnv({ APP_URL: "https://wedesk.example/" });
  assert.equal(settingsProblem(), null, "a slash at the end is forgiven");
  withEnv({ NODE_ENV: "development", DATABASE_URL: undefined });
  assert.equal(settingsProblem(), null, "your own computer needs no settings");
});

test("the database connection is always checked, with Supabase's own certificate built in", () => {
  const ca = (address: string) => (poolConfig(address).ssl as { ca?: string; rejectUnauthorized: boolean }).ca;
  withEnv({});
  const supabase = "postgresql://postgres.abc:pw@aws-0-ap-south-1.pooler.supabase.com:6543/postgres";
  const cert = new X509Certificate(ca(supabase)!);
  assert.equal(cert.fingerprint256, "80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA");
  assert.ok(new Date(cert.validTo) > new Date(), "Supabase's certificate has expired: get the new one");
  assert.deepEqual(poolConfig(supabase).ssl, { ca: ca(supabase), rejectUnauthorized: true });
  assert.equal(ca("postgresql://u:p@db.example.com/x"), undefined, "others are checked against the usual public list");
  assert.equal(ca("postgresql://u:p@supabase.com.example.org/x"), undefined, "a look-alike address gets no special trust");
  // Pasted from an env file: in quotes, with \n written out.
  withEnv({ DATABASE_CA: '"-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----"' });
  assert.equal(ca(supabase), "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----");
});

test("provider errors become something to do, without repeating addresses or names", () => {
  const wrapped = (message: string, code?: string) => new Error("Failed query: select", { cause: Object.assign(new Error(message), { code }) });
  assert.match(databaseProblem(wrapped('relation "shops" does not exist', "42P01")), /tables/);
  assert.match(databaseProblem(wrapped("self-signed certificate in certificate chain", "SELF_SIGNED_CERT_IN_CHAIN")), /DATABASE_CA/);
  // The exact words of Supabase's connection pooler (github.com/supabase/supavisor, lib/supavisor/errors).
  for (const said of [
    '(EWRONGPASSWORD) password authentication failed for user "postgres"',
    "(EAUTHQUERY) user not found in the database",
    "(ENOTFOUND) tenant/user postgres.abcd not found",
    "(ENOIDENTIFIER) no tenant identifier provided (external_id or sni_hostname required)",
    "(ECIRCUITBREAKER) circuit breaker open for operation: auth_error",
  ]) {
    assert.match(databaseProblem(wrapped(said, "XX000")), /wrong user or password, or the Supabase project is paused/, said);
  }
  assert.match(databaseProblem(wrapped("getaddrinfo ENOTFOUND aws-0-x.pooler.supabase.com", "ENOTFOUND")), /address/);
  assert.match(databaseProblem(new TypeError("Invalid URL")), /address/);
  assert.match(storageProblem(new Error("storage check failed: 404 ")), /S3_BUCKET/);
  assert.match(storageProblem(new Error("storage check failed: 403 ")), /S3_SECRET_ACCESS_KEY/);
  assert.match(storageProblem(new TypeError("fetch failed", { cause: Object.assign(new Error("getaddrinfo ENOTFOUND secret-project.supabase.co"), { code: "ENOTFOUND" }) })), /S3_ENDPOINT/);
  for (const text of [databaseProblem(wrapped("getaddrinfo ENOTFOUND secret-host")), databaseProblem(wrapped('password authentication failed for user "secret-host"'))]) {
    assert.ok(!text.includes("secret-host"), "the health page is public");
  }
});

test("Vercel is told to call a cleanup address that exists", () => {
  // `schedules` and not the older `crons`, which the free plan runs only once a day.
  const { schedules, regions } = JSON.parse(readFileSync("vercel.json", "utf8"));
  assert.ok(existsSync(`src/app${schedules.cleanup.path}/route.ts`));
  assert.match(readFileSync(`src/app${schedules.cleanup.path}/route.ts`, "utf8"), /export const POST/, "schedules send POST");
  // The privacy page promises "within the hour": 10 minutes of grace, 30 between runs, up to 15 of Vercel's own delay.
  assert.equal(schedules.cleanup.schedule, "*/30 * * * *", "every run uses up processor time, and less than 15 minutes apart is refused");
  assert.equal(regions.length, 1, "the free plan allows one region");
});

test("the first build on Vercel works before any setting exists, and fails loudly on a wrong one", () => {
  const run = (env: Record<string, string>) => spawnSync(process.execPath, ["scripts/migrate.ts"], { env: { PATH: before.PATH!, ...env } as unknown as NodeJS.ProcessEnv, encoding: "utf8", timeout: 20_000 });
  const first = run({ VERCEL: "1" });
  assert.equal(first.status, 0);
  assert.match(first.stdout, /DATABASE_URL is not set yet/);
  assert.equal(run({}).status, 1, "on your own computer it is a mistake");
  const wrong = run({ VERCEL: "1", DATABASE_URL: "postgresql://u:p@127.0.0.1:1/x" });
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /DATABASE_URL/);
});

test("a password that is refused right after it was changed is tried again", async () => {
  let logins = 0;
  // Speaks just enough Postgres to say no: first to the password, then for a reason that waiting does not cure.
  const server = createServer((socket) =>
    socket.once("data", () => {
      const no = logins++ ? "SFATAL\0C3D000\0Mdatabase is not there\0\0" : "SFATAL\0C28P01\0Mpassword authentication failed\0\0";
      const head = Buffer.from("E\0\0\0\0");
      head.writeInt32BE(no.length + 4, 1);
      socket.end(Buffer.concat([head, Buffer.from(no)]));
    }),
  ).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = `postgresql://u:p@127.0.0.1:${(server.address() as AddressInfo).port}/x`;
  const [code] = await once(spawn(process.execPath, ["scripts/migrate.ts"], { env: { PATH: before.PATH!, DATABASE_URL: address } as unknown as NodeJS.ProcessEnv }), "exit");
  server.close();
  assert.equal(logins, 2);
  assert.equal(code, 1);
});

test("Supabase's public web API has no rights on any table, now or later", async () => {
  const pg = new PGlite();
  // What a new Supabase project looks like before the first deployment.
  await pg.exec("create role anon; create role authenticated; alter default privileges in schema public grant all on tables to anon, authenticated;");
  await migrate(drizzle(pg), { migrationsFolder: MIGRATIONS });
  await pg.exec("create table added_later (id int)");
  const { rows } = await pg.query(
    `select c.relname from pg_class c, unnest(array['anon', 'authenticated']) r
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege(r, c.oid, 'select, insert, update, delete, truncate')`,
  );
  assert.deepEqual(rows, []);
  await pg.close();
});
