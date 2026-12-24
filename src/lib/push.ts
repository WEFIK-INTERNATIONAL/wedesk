import { createECDH, createHmac, createPrivateKey, sign } from "node:crypto";
import { and, desc, eq, gt, inArray, or, sql } from "drizzle-orm";
import { files, getDb, jobs, pushes, sessions, shops } from "./db/index.ts";
import { appSecret } from "./env.ts";
import type { Session } from "./auth.ts";

// Tells a shop's phone about a new job while the phone is locked in a pocket (Web Push, RFC 8030 and 8292).
// Google, Apple, Mozilla and Microsoft carry these messages for free. They are sent empty, so none of them learns
// anything about a job: the phone wakes up, public/sw.js asks /api/push what is new, and shows that.

/** Our server calls an address that a browser gave us, so only the browser makers' own services are accepted. */
const SERVICE = /(^|\.)(googleapis\.com|google\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
export function isPushAddress(text: string): boolean {
  const url = URL.parse(text);
  return url?.protocol === "https:" && !url.port && !url.username && SERVICE.test(url.hostname) && text.length <= 1000;
}

const base64 = (data: string | Buffer) => Buffer.from(data).toString("base64url");

let made: { open: string; secret: ReturnType<typeof createPrivateKey> } | undefined;
/** The key that signs our messages follows from APP_SECRET, so there is nothing more to set up. */
function keys() {
  if (made) return made;
  const d = createHmac("sha256", appSecret()).update("web push").digest();
  const curve = createECDH("prime256v1");
  curve.setPrivateKey(d);
  const open = curve.getPublicKey(); // one byte, then x and y
  const key = { kty: "EC", crv: "P-256", d: base64(d), x: base64(open.subarray(1, 33)), y: base64(open.subarray(33)) };
  return (made = { open: base64(open), secret: createPrivateKey({ format: "jwk", key }) });
}
/** What a browser needs to accept messages from us and from nobody else. */
export const pushKey = () => keys().open;

/** Proves to the push service that the message comes from us. */
export function pushTicket(address: string, now = Date.now()): string {
  // "sub" says who is responsible for the messages. Apple refuses anything but a real https or mailto address.
  const sub = process.env.APP_URL?.startsWith("https:") ? process.env.APP_URL : "https://www.wefik.in";
  const claims = { aud: new URL(address).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub };
  const text = `${base64(JSON.stringify({ typ: "JWT", alg: "ES256" }))}.${base64(JSON.stringify(claims))}`;
  return `vapid t=${text}.${base64(sign("sha256", Buffer.from(text), { key: keys().secret, dsaEncoding: "ieee-p1363" }))}, k=${keys().open}`;
}

/** Remembers where to reach this device, or forgets it. It also goes when the device is logged out. */
export async function savePushAddress(sessionId: string, address: string | null) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(pushes).where(or(eq(pushes.sessionId, sessionId), address ? eq(pushes.address, address) : undefined));
    if (address) await tx.insert(pushes).values({ sessionId, address });
  });
  if (address) await knock([{ sessionId, address }]); // the first message proves that it works
}

export async function pushAddress(sessionId: string): Promise<string | null> {
  const db = await getDb();
  const [row] = await db.select({ address: pushes.address }).from(pushes).where(eq(pushes.sessionId, sessionId));
  return row?.address ?? null;
}

/** Wakes every device of the shop that asked for it. Called after the customer has the answer, and never fails it. */
export async function tellShop(shopId: string) {
  try {
    const db = await getDb();
    await knock(
      await db
        .select({ sessionId: pushes.sessionId, address: pushes.address })
        .from(pushes)
        .innerJoin(sessions, eq(sessions.id, pushes.sessionId))
        .innerJoin(shops, eq(shops.ownerId, sessions.userId))
        .where(and(eq(shops.id, shopId), gt(sessions.expiresAt, sql`now()`))),
    );
  } catch (e) {
    console.error("Could not tell the shop about a new job:", e);
  }
}

async function knock(devices: { sessionId: string; address: string }[]) {
  const gone: string[] = [];
  await Promise.all(
    devices.map(async ({ sessionId, address }) => {
      // An hour later the news is old. "topic" lets a newer message replace one that is still waiting for the phone.
      const headers = { authorization: pushTicket(address), ttl: "3600", urgency: "high", topic: "job" };
      const res = await fetch(address, { method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(8000) }).catch(() => null);
      // Switched off in the browser, or signed with an earlier APP_SECRET.
      if (res && [401, 403, 404, 410].includes(res.status)) gone.push(sessionId);
      else if (!res?.ok) console.error("A push service did not take the message:", res?.status ?? "no answer");
    }),
  );
  if (gone.length) await (await getDb()).delete(pushes).where(inArray(pushes.sessionId, gone));
}

export type News = { title: string; body: string };
/** What the phone shows after it was woken. No file or customer names: a locked screen is public. */
export async function news(session: Session): Promise<News> {
  const db = await getDb();
  const [[job], [device]] = await Promise.all([
    db
      .select({
        code: jobs.code,
        service: jobs.serviceName,
        at: jobs.submittedAt,
        files: sql<number>`(select count(*)::int from ${files} where ${files.jobId} = ${jobs.id} and ${files.removeAt} is null)`,
        waiting: sql<number>`(count(*) over ())::int`,
      })
      .from(jobs)
      .where(and(eq(jobs.shopId, session.shop.id), eq(jobs.status, "received")))
      .orderBy(desc(jobs.submittedAt))
      .limit(1),
    db.select({ since: pushes.createdAt }).from(pushes).where(eq(pushes.sessionId, session.id)),
  ]);
  if (device && (!job || job.at! < device.since) && Date.now() - device.since.getTime() < 120_000)
    return { title: "Messages are on", body: "This is how WeDesk tells you about a new job." };
  if (!job) return { title: "No new jobs", body: "Everything that came in has been taken care of." };
  const what = job.service ?? (job.files === 1 ? "1 file to print" : `${job.files} files to print`);
  return { title: `New job ${job.code}`, body: job.waiting > 1 ? `${what}. ${job.waiting} jobs are waiting.` : what };
}
