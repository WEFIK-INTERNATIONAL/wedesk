import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt, ne, sql } from "drizzle-orm";
import { getDb, passwordResets, sessions, shops, users, type Shop } from "./db/index.ts";

const derive = promisify(scrypt) as (pw: string, salt: Buffer, length: number, o: ScryptOptions) => Promise<Buffer>;
// OWASP's scrypt setting for 32 MB of memory.
const COST: ScryptOptions = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

const DAY = 24 * 60 * 60 * 1000;
const SESSION_MS = 30 * DAY;
const RESET_MS = 60 * 60 * 1000;

export const randomToken = () => randomBytes(24).toString("base64url");
export const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password.normalize("NFKC"), salt, 32, COST);
  return `s1$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

// Compared against when the email is unknown, so both cases take the same time.
let decoy: Promise<string> | undefined;

export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [, salt = "", key = ""] = (stored ?? (await (decoy ??= hashPassword(randomToken())))).split("$");
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(password.normalize("NFKC"), Buffer.from(salt, "base64url"), 32, COST);
  // The length check also keeps a damaged, empty hash from ever matching.
  return expected.length === 32 && timingSafeEqual(actual, expected) && stored !== undefined;
}

/** Turns a unique-constraint failure into the name of the constraint. */
function violated(e: unknown): string | undefined {
  for (let err = e as { code?: string; constraint?: string; cause?: unknown } | undefined; err; err = err.cause as typeof err) {
    if (err.code === "23505") return err.constraint ?? "unknown";
  }
  return undefined;
}

export async function register(input: { email: string; password: string; shopName: string; slug: string }) {
  const db = await getDb();
  const passwordHash = await hashPassword(input.password);
  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({ email: input.email, passwordHash }).returning({ id: users.id });
      await tx.insert(shops).values({ ownerId: user!.id, slug: input.slug, name: input.shopName });
      return { userId: user!.id };
    });
  } catch (e) {
    const which = violated(e);
    if (which?.includes("email")) return { error: "email_taken" as const };
    if (which?.includes("slug")) return { error: "slug_taken" as const };
    throw e;
  }
}

export async function checkLogin(email: string, password: string): Promise<string | null> {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.email, email));
  return (await verifyPassword(password, user?.passwordHash)) ? user!.id : null;
}

export async function createSession(userId: string, device: string): Promise<string> {
  const db = await getDb();
  const token = randomToken();
  await db.insert(sessions).values({ id: digest(token), userId, device, expiresAt: new Date(Date.now() + SESSION_MS) });
  return token;
}

export type Session = { id: string; userId: string; email: string; shop: Shop };

export async function readSession(token: string): Promise<Session | null> {
  const db = await getDb();
  const [row] = await db
    .select({ id: sessions.id, seenAt: sessions.seenAt, userId: users.id, email: users.email, shop: shops })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(shops, eq(shops.ownerId, users.id))
    .where(and(eq(sessions.id, digest(token)), gt(sessions.expiresAt, sql`now()`)));
  if (!row) return null;
  // A counter PC in daily use should stay signed in, but it need not be written on every poll.
  if (Date.now() - row.seenAt.getTime() > DAY) {
    await db
      .update(sessions)
      .set({ seenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_MS) })
      .where(eq(sessions.id, row.id));
  }
  return { id: row.id, userId: row.userId, email: row.email, shop: row.shop };
}

export async function endSession(token: string) {
  const db = await getDb();
  await db.delete(sessions).where(eq(sessions.id, digest(token)));
}

export async function listDevices(userId: string) {
  const db = await getDb();
  return db
    .select({ id: sessions.id, device: sessions.device, seenAt: sessions.seenAt })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, sql`now()`)))
    .orderBy(sql`${sessions.seenAt} desc`);
}

export async function endOtherSessions(userId: string, keep: string) {
  const db = await getDb();
  await db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, keep)));
}

export async function changePassword(session: Session, current: string, next: string): Promise<boolean> {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, session.userId));
  if (!(await verifyPassword(current, user?.passwordHash))) return false;
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, session.userId));
  await endOtherSessions(session.userId, session.id);
  return true;
}

/** Returns the token for the emailed link, or null when nobody has that address. */
export async function startReset(email: string): Promise<string | null> {
  const db = await getDb();
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!user) return null;
  const token = randomToken();
  await db.insert(passwordResets).values({ id: digest(token), userId: user.id, expiresAt: new Date(Date.now() + RESET_MS) });
  return token;
}

/** Works once. Signs out every device, since a reset may mean somebody else had the password. */
export async function finishReset(token: string, password: string): Promise<boolean> {
  const db = await getDb();
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const [reset] = await tx
      .delete(passwordResets)
      .where(and(eq(passwordResets.id, digest(token)), gt(passwordResets.expiresAt, sql`now()`)))
      .returning({ userId: passwordResets.userId });
    if (!reset) return false;
    await tx.update(users).set({ passwordHash }).where(eq(users.id, reset.userId));
    await tx.delete(passwordResets).where(eq(passwordResets.userId, reset.userId));
    await tx.delete(sessions).where(eq(sessions.userId, reset.userId));
    return true;
  });
}
