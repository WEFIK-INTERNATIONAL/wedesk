import { getDb, shops } from "./db/index.ts";
import { settingsProblem } from "./env.ts";
import { storage } from "./storage.ts";
import { wakeProblem } from "./wake.ts";

/** Everything an error says, down to its root cause. For the log and for choosing the advice below. */
export function reason(e: unknown): string {
  const said: string[] = [];
  for (let x = e as { message?: string; code?: string; cause?: unknown } | undefined; x; x = x.cause as typeof x) said.push([x.code, x.message].filter(Boolean).join(" "));
  return said.join(" <- ");
}

// Fixed sentences on purpose: /api/health is public, and the provider's own message can name hosts and users.

export function databaseProblem(e: unknown): string {
  const why = reason(e);
  if (/42P01/.test(why)) return "The database has no tables yet. Deploy again, or run npm run db:migrate.";
  if (/CERT|certificate|PEM/i.test(why)) return "The database's certificate is not accepted. Remove DATABASE_CA for Supabase, or give the right one.";
  // The wording of Supabase's connection pooler for a wrong user, a wrong password and a paused project.
  if (/28P01|password|SASL|tenant|authentication|EAUTH|ECIRCUIT/i.test(why)) return "DATABASE_URL has a wrong user or password, or the Supabase project is paused.";
  return "The database cannot be reached. Check the address in DATABASE_URL.";
}

export function storageProblem(e: unknown): string {
  const why = reason(e);
  if (/ 404\b/.test(why)) return "The file storage has no bucket with the name in S3_BUCKET.";
  if (/ 40[013]\b/.test(why)) return "The file storage refuses the keys. Check S3_REGION, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY.";
  return "The file storage cannot be reached. Check S3_ENDPOINT.";
}

/** What still has to be put right before the site can work. Empty when everything does. */
export async function problems(): Promise<string[]> {
  const settings = settingsProblem();
  if (settings) return [settings];
  const check = (what: string, work: () => Promise<unknown>, advice: (e: unknown) => string) =>
    work().then(
      () => [],
      (e) => {
        console.error(`${what} check failed: ${reason(e)}`);
        return [advice(e)];
      },
    );
  const found = await Promise.all([
    check("Database", async () => (await getDb()).select({ id: shops.id }).from(shops).limit(1), databaseProblem),
    check("Storage", async () => storage().reach(), storageProblem),
    wakeProblem().then((problem) => (problem ? [problem] : [])),
  ]);
  return found.flat();
}
