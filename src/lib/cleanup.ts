import { and, asc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { computers, events, files, getDb, jobs, limits, passwordResets, sessions, type FileRow } from "./db/index.ts";
import { partKey } from "./jobs.ts";
import { partCount } from "./limits.ts";
import { ACTIVE } from "./status.ts";
import { storage } from "./storage.ts";

const BATCH = 40;
const TIME_MS = 25_000;

/**
 * Deletes one file's objects for real, then records it. A failure is written down and tried again later,
 * waiting longer each time. The part after the last recorded one is included, in case the server stopped
 * between storing it and noting it.
 */
async function purge(file: FileRow): Promise<boolean> {
  const db = await getDb();
  try {
    const last = Math.min(file.parts + 1, partCount(file.size));
    for (let part = 0; part < last; part++) await storage().remove(partKey(file, part));
    await db.update(files).set({ deletedAt: new Date(), deleteError: null, retryAt: null }).where(eq(files.id, file.id));
    return true;
  } catch (e) {
    const attempts = file.deleteAttempts + 1;
    const wait = Math.min(2 ** attempts, 360); // minutes
    const reason = e instanceof Error ? e.message : String(e);
    console.error(`Could not delete file ${file.id} (attempt ${attempts}): ${reason}`);
    await db
      .update(files)
      .set({ deleteAttempts: attempts, deleteError: reason.slice(0, 300), retryAt: new Date(Date.now() + wait * 60_000) })
      .where(eq(files.id, file.id));
    return false;
  }
}

/** Deletes whatever somebody has just asked to delete, without waiting for the next sweep. */
export async function purgeJob(jobId: string) {
  const db = await getDb();
  const due = await db
    .select()
    .from(files)
    .where(and(eq(files.jobId, jobId), isNull(files.deletedAt), lte(files.removeAt, sql`now()`)));
  await Promise.all(due.map(purge));
}

/**
 * Removes everything that is past its time. Safe to run twice at once and safe to stop half way:
 * the next run picks up what is left. `more` says there is work left over.
 */
export async function cleanup(): Promise<{ deleted: number; failed: number; more: boolean }> {
  const db = await getDb();
  const stopAt = Date.now() + TIME_MS;
  // Files stop being readable the moment they expire. Their bytes go ten minutes later, so a
  // download that began in time is not cut off.
  const expired = sql`${jobs.expiresAt} <= now() - interval '10 minutes'`;
  let deleted = 0;
  let failed = 0;
  let more = false;

  do {
    const due = await db
      .select({ file: files })
      .from(files)
      .innerJoin(jobs, eq(jobs.id, files.jobId))
      .where(
        and(
          isNull(files.deletedAt),
          or(lte(files.removeAt, sql`now()`), expired),
          or(isNull(files.retryAt), lte(files.retryAt, sql`now()`)),
        ),
      )
      .orderBy(asc(files.createdAt))
      .limit(BATCH);
    for (let i = 0; i < due.length; i += 5) {
      const done = await Promise.all(due.slice(i, i + 5).map((d) => purge(d.file)));
      deleted += done.filter(Boolean).length;
      failed += done.filter((ok) => !ok).length;
    }
    more = due.length === BATCH;
  } while (more && Date.now() < stopAt);

  // A job is only finished with once none of its files are left in storage.
  const empty = sql`not exists (select 1 from ${files} where ${files.jobId} = ${jobs.id} and ${files.deletedAt} is null)`;
  await db.delete(jobs).where(and(eq(jobs.status, "draft"), expired, empty));
  await db.transaction(async (tx) => {
    const over = await tx.select({ id: jobs.id, status: jobs.status, kind: jobs.kind }).from(jobs).where(and(isNull(jobs.purgedAt), expired, empty)).limit(500).for("update");
    const ids = over.map((j) => j.id);
    if (!ids.length) return;
    const now = new Date();
    await tx.update(jobs).set({ purgedAt: now, codeActive: false }).where(inArray(jobs.id, ids));
    // Nobody answered this request in 30 days. Who asked is not the shop's business any more.
    await tx
      .update(jobs)
      .set({ customerName: "", customerPhone: "", note: "" })
      .where(and(inArray(jobs.id, ids), eq(jobs.kind, "service"), inArray(jobs.status, ACTIVE)));
    await tx.update(jobs).set({ status: "expired", closedAt: now, changedAt: now }).where(and(inArray(jobs.id, ids), inArray(jobs.status, ACTIVE)));
    const printed = over.filter((j) => j.kind === "print").map((j) => ({ jobId: j.id, type: "files_deleted" }));
    if (printed.length) await tx.insert(events).values(printed);
  });
  await db.delete(jobs).where(and(lte(jobs.purgedAt, sql`now()`), lte(jobs.closedAt, sql`now() - interval '30 days'`), empty));

  await Promise.all([
    db.delete(sessions).where(lte(sessions.expiresAt, sql`now()`)),
    db.delete(passwordResets).where(lte(passwordResets.expiresAt, sql`now()`)),
    db.delete(limits).where(lte(limits.resetAt, sql`now()`)),
    // Computers that asked to print for a shop and were never accepted.
    db.delete(computers).where(and(isNull(computers.shopId), lte(computers.createdAt, sql`now() - interval '1 hour'`))),
  ]);
  return { deleted, failed, more };
}
