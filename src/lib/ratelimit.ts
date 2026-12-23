import { createHmac } from "node:crypto";
import { isIPv6 } from "node:net";
import { sql } from "drizzle-orm";
import { getDb, limits } from "./db/index.ts";
import { appSecret } from "./env.ts";

/**
 * Counts one more use of `key` and says whether it is still within `max` per `seconds`.
 * Lives in Postgres, so it holds across server instances without another service.
 */
export async function allow(key: string, max: number, seconds: number): Promise<boolean> {
  const db = await getDb();
  const over = sql`${limits.resetAt} <= now()`;
  const until = sql`now() + make_interval(secs => ${seconds})`;
  const [row] = await db
    .insert(limits)
    .values({ key, count: 1, resetAt: until })
    .onConflictDoUpdate({
      target: limits.key,
      set: {
        count: sql`case when ${over} then 1 else ${limits.count} + 1 end`,
        resetAt: sql`case when ${over} then ${until} else ${limits.resetAt} end`,
      },
    })
    .returning({ count: limits.count });
  return (row?.count ?? 1) <= max;
}

/**
 * Who is calling, as a keyed hash so no address is ever stored.
 *
 * ponytail: trusts the proxy's headers, which Vercel and any sane reverse proxy overwrite.
 * Running it bare on the internet would let callers pick their own address. SETUP.md says so.
 */
export function caller(headers: Headers): string {
  const ip = headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  // One phone on Jio or Airtel moves freely inside its /64, so that is the caller, not the full address.
  const who = isIPv6(ip) && !ip.startsWith("::ffff:") ? [...ip.split("::")[0]!.split(":"), "0", "0", "0"].slice(0, 4).join(":") : ip;
  return createHmac("sha256", appSecret()).update(who).digest("base64url").slice(0, 22);
}
