import { randomInt } from "node:crypto";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { randomToken } from "./auth.ts";
import { events, files, getDb, jobs, services, shops, type FileRow, type Job, type Shop, type Tx } from "./db/index.ts";
import { shopStorageLimit, totalStorageLimit } from "./env.ts";
import { AppError } from "./errors.ts";
import { cleanName, sniff } from "./files.ts";
import { nextOpening } from "./hours.ts";
import { MAX_FILES, MAX_JOB_BYTES, PART_BYTES, partCount, type FileType } from "./limits.ts";
import { estimateAll, parseRange } from "./price.ts";
import { ACTIVE, isActive, type Kind, type Status } from "./status.ts";
import { storage } from "./storage.ts";

const HOUR = 60 * 60 * 1000;
const DRAFT_MS = HOUR;
const SERVICE_MS = 30 * 24 * HOUR;

// ---------------------------------------------------------------- when files must go

/** Not collected yet: the clock starts when the shop can next see the job, not at midnight on a Sunday. */
function waitingUntil(shop: Shop, kind: Kind, now = new Date()): Date {
  if (kind === "service") return new Date(now.getTime() + SERVICE_MS);
  return new Date(nextOpening(shop.hours, now).getTime() + shop.keepWaitingHours * HOUR);
}
const doneUntil = (shop: Shop, now = new Date()) => new Date(now.getTime() + shop.keepDoneHours * HOUR);

export const partKey = (f: Pick<FileRow, "shopId" | "jobId" | "id">, part: number) => `shops/${f.shopId}/${f.jobId}/${f.id}/${part}`;

const log = (tx: Tx, jobId: string, type: string) => tx.insert(events).values({ jobId, type });

// ---------------------------------------------------------------- customer: uploading

export type NewFile = { name: string; type: FileType; size: number; pages: number | null; locked: boolean };

/**
 * Adds files to a draft, creating the draft on first use. Locks the shop, so its own limit is exact.
 * ponytail: the limit for all shops together is read without a lock and can overshoot by the uploads that
 * start in the same instant. TOTAL_STORAGE_MB is set 10% under the bucket's size for that reason.
 */
export async function addFiles(shopId: string, token: string | null, incoming: NewFile[]) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [shop] = await tx.select().from(shops).where(eq(shops.id, shopId)).for("update");
    if (!shop) throw new AppError("not_found", 404);
    if (shop.paused) throw new AppError("paused", 409);

    let job: Pick<Job, "id" | "token"> | undefined;
    if (token) {
      [job] = await tx.select().from(jobs).where(liveDraft(shopId, token));
      if (!job) throw new AppError("draft_expired", 410);
    }

    const [held] = await tx
      .select({
        mine: sql<number>`coalesce(sum(${files.size}) filter (where ${files.shopId} = ${shopId}), 0)`.mapWith(Number),
        all: sql<number>`coalesce(sum(${files.size}), 0)`.mapWith(Number),
      })
      .from(files)
      .where(isNull(files.deletedAt));
    const bytes = incoming.reduce((n, f) => n + f.size, 0);
    if (held!.mine + bytes > shopStorageLimit() || held!.all + bytes > totalStorageLimit()) throw new AppError("storage_full", 507);

    const kept = job ? await tx.select().from(files).where(and(eq(files.jobId, job.id), isNull(files.removeAt))) : [];
    if (kept.length + incoming.length > MAX_FILES) throw new AppError("too_many_files");
    if (kept.reduce((n, f) => n + f.size, bytes) > MAX_JOB_BYTES) throw new AppError("job_too_big");

    const expiresAt = new Date(Date.now() + DRAFT_MS);
    if (job) await tx.update(jobs).set({ expiresAt }).where(eq(jobs.id, job.id));
    else [job] = await tx.insert(jobs).values({ shopId, kind: "print", token: randomToken(), expiresAt }).returning();

    const added = await tx
      .insert(files)
      .values(incoming.map((f, i) => ({ ...f, name: cleanName(f.name), shopId, jobId: job!.id, position: kept.length + i })))
      .returning({ id: files.id });
    return { token: job!.token, ids: added.map((f) => f.id) };
  });
}

const liveDraft = (shopId: string, token: string) =>
  and(eq(jobs.shopId, shopId), eq(jobs.token, token), eq(jobs.status, "draft"), gte(jobs.expiresAt, sql`now()`));

/**
 * Stores one part. Parts must arrive in order; repeating one that already arrived is harmless, so a
 * phone that lost the answer can simply ask again. Returns how many parts are safely stored.
 */
export async function putPart(fileId: string, token: string, part: number, bytes: Uint8Array) {
  const db = await getDb();
  const [row] = await db
    .select({ file: files, job: jobs })
    .from(files)
    .innerJoin(jobs, eq(jobs.id, files.jobId))
    .where(and(eq(files.id, fileId), eq(jobs.token, token)));
  if (!row) throw new AppError("not_found", 404);
  const { file, job } = row;
  if (job.status !== "draft" || job.expiresAt < new Date() || file.removeAt) throw new AppError("draft_expired", 410);

  const total = partCount(file.size);
  if (part !== file.parts || part >= total) return { received: file.parts, done: file.parts === total };
  if (bytes.length !== (part === total - 1 ? file.size - part * PART_BYTES : PART_BYTES)) throw new AppError("bad_input");

  let type = file.type;
  if (part === 0) {
    const real = sniff(bytes);
    if (!real) {
      await db.update(files).set({ removeAt: new Date() }).where(eq(files.id, file.id));
      throw new AppError("bad_type", 415);
    }
    type = real; // a PNG named .jpg is fine, it just gets its true type
  }

  await storage().put(partKey(file, part), bytes);
  const saved = await db
    .update(files)
    .set({ parts: part + 1, type })
    .where(and(eq(files.id, file.id), eq(files.parts, part), isNull(files.removeAt)))
    .returning({ parts: files.parts });
  if (!saved.length) {
    const [now] = await db.select({ parts: files.parts }).from(files).where(and(eq(files.id, file.id), isNull(files.removeAt)));
    if (now) return { received: now.parts, done: now.parts === total }; // the same part won from another request
    await storage().remove(partKey(file, part)); // removed meanwhile: leave nothing behind
    throw new AppError("draft_expired", 410);
  }
  await db.update(jobs).set({ expiresAt: new Date(Date.now() + DRAFT_MS) }).where(and(eq(jobs.id, job.id), eq(jobs.status, "draft")));
  return { received: part + 1, done: part + 1 === total };
}

/** Takes a file off a draft. Returns the draft's id, so its bytes can be deleted straight away. */
export async function dropFile(fileId: string, token: string): Promise<string | undefined> {
  const db = await getDb();
  const draft = db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.token, token), eq(jobs.status, "draft")));
  const [file] = await db
    .update(files)
    .set({ removeAt: new Date() })
    .where(and(eq(files.id, fileId), inArray(files.jobId, draft)))
    .returning({ jobId: files.jobId });
  return file?.jobId;
}

// ---------------------------------------------------------------- customer: sending

export type FileChoice = { id: string; color: boolean; duplex: boolean; copies: number; range: string | null };

export async function submitPrint(shopId: string, token: string, input: { files: FileChoice[]; note: string }) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [shop] = await tx.select().from(shops).where(eq(shops.id, shopId)).for("update");
    const [job] = await tx.select().from(jobs).where(and(eq(jobs.shopId, shopId), eq(jobs.token, token)));
    if (!shop || !job) throw new AppError("draft_expired", 410);
    if (job.status !== "draft") return { code: job.code!, token }; // tapped twice
    if (job.expiresAt < new Date()) throw new AppError("draft_expired", 410);
    if (shop.paused) throw new AppError("paused", 409);
    if (!input.files.length) throw new AppError("no_files");

    const held = await tx.select().from(files).where(and(eq(files.jobId, job.id), isNull(files.removeAt)));
    const chosen = input.files.map((c) => {
      const file = held.find((f) => f.id === c.id);
      if (!file) throw new AppError("draft_expired", 410);
      if (file.parts !== partCount(file.size)) throw new AppError("incomplete", 409);
      // The option may have been switched off while the customer was choosing. Never change it silently.
      if (c.color && !shop.colorOn) throw new AppError("color_off", 409);
      const range = c.range ? parseRange(c.range) : null;
      if (c.range && !range) throw new AppError("bad_range");
      return { id: file.id, pages: file.pages, color: c.color, duplex: c.duplex && shop.duplexOn, copies: c.copies, range };
    });

    for (const [position, { id, color, duplex, copies, range }] of chosen.entries()) {
      await tx.update(files).set({ position, color, duplex, copies, range }).where(eq(files.id, id));
    }
    const left = held.filter((f) => !chosen.some((c) => c.id === f.id)).map((f) => f.id);
    if (left.length) await tx.update(files).set({ removeAt: new Date() }).where(inArray(files.id, left));

    const code = await freeCode(tx, shopId);
    const now = new Date();
    await tx
      .update(jobs)
      .set({
        status: "received",
        code,
        codeActive: true,
        note: input.note,
        estimate: estimateAll(shop.rates, chosen),
        submittedAt: now,
        changedAt: now,
        expiresAt: waitingUntil(shop, "print", now),
      })
      .where(eq(jobs.id, job.id));
    await log(tx, job.id, "received");
    return { code, token };
  });
}

export async function requestService(shopId: string, serviceId: string, input: { name: string; phone: string; note: string }) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [shop] = await tx.select().from(shops).where(eq(shops.id, shopId)).for("update");
    const [service] = await tx
      .select()
      .from(services)
      .where(and(eq(services.id, serviceId), eq(services.shopId, shopId), eq(services.active, true)));
    if (!shop || !service) throw new AppError("not_found", 404);
    if (shop.paused) throw new AppError("paused", 409);
    const now = new Date();
    const token = randomToken();
    const code = await freeCode(tx, shopId);
    const [job] = await tx
      .insert(jobs)
      .values({
        shopId,
        kind: "service",
        status: "received",
        code,
        codeActive: true,
        token,
        serviceId,
        serviceName: service.name,
        customerName: input.name,
        customerPhone: input.phone,
        note: input.note,
        estimate: service.feeFrom || (service.govtFee === null && service.shopFee === null) ? null : (service.govtFee ?? 0) + (service.shopFee ?? 0),
        submittedAt: now,
        changedAt: now,
        expiresAt: waitingUntil(shop, "service", now),
      })
      .returning({ id: jobs.id });
    await log(tx, job!.id, "received");
    return { code, token };
  });
}

/**
 * A random number nobody in this shop is holding. The caller has locked the shop row, so two customers
 * cannot be offered the same one; the unique index is there in case that is ever forgotten.
 */
async function freeCode(tx: Tx, shopId: string): Promise<string> {
  const rows = await tx.select({ code: jobs.code }).from(jobs).where(and(eq(jobs.shopId, shopId), eq(jobs.codeActive, true)));
  const taken = new Set(rows.map((r) => r.code));
  if (taken.size > 8000) throw new AppError("storage_full", 507);
  for (;;) {
    const code = String(randomInt(1000, 10_000));
    if (!taken.has(code)) return code;
  }
}

// ---------------------------------------------------------------- customer: afterwards

export async function customerJob(shopId: string, token: string) {
  const db = await getDb();
  const [job] = await db.select().from(jobs).where(and(eq(jobs.shopId, shopId), eq(jobs.token, token), ne(jobs.status, "draft")));
  if (!job) return null;
  const list = await db.select().from(files).where(eq(files.jobId, job.id)).orderBy(asc(files.position));
  let ahead = 0;
  if (job.status === "received" && job.kind === "print") {
    const [n] = await db
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(jobs)
      .where(
        and(
          eq(jobs.shopId, shopId),
          eq(jobs.kind, "print"),
          inArray(jobs.status, ["received", "processing"]),
          lt(jobs.submittedAt, job.submittedAt!),
          // Yesterday's forgotten jobs are not a queue.
          gte(jobs.submittedAt, sql`now() - interval '12 hours'`),
        ),
      );
    ahead = n!.n;
  }
  return {
    kind: job.kind,
    status: job.status,
    code: job.code!,
    serviceName: job.serviceName,
    note: job.note,
    amount: job.amount,
    estimate: job.estimate,
    paid: job.paidBy !== null,
    submittedAt: job.submittedAt!.toISOString(),
    expiresAt: job.expiresAt.toISOString(),
    ahead,
    files: list
      .filter((f) => wasSent(f, job))
      .map((f) => ({
        name: f.name,
        type: f.type,
        pages: f.pages,
        locked: f.locked,
        color: f.color,
        duplex: f.duplex,
        copies: f.copies,
        range: f.range,
        gone: !readable(f, job),
      })),
  };
}
export type CustomerJob = NonNullable<Awaited<ReturnType<typeof customerJob>>>;

/** Status by four digits. Deliberately says nothing else: anyone can type four digits. */
export async function lookupCode(shopId: string, code: string) {
  const db = await getDb();
  const [job] = await db
    .select({ kind: jobs.kind, status: jobs.status })
    .from(jobs)
    .where(and(eq(jobs.shopId, shopId), eq(jobs.code, code), eq(jobs.codeActive, true)));
  return job ?? null;
}

/** The customer's "delete my files". Also cancels the job if the shop has not started on it. */
export async function customerDelete(token: string): Promise<string | null> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [job] = await tx.select().from(jobs).where(eq(jobs.token, token)).for("update");
    if (!job) return null;
    const now = new Date();
    await tx.update(files).set({ removeAt: now }).where(and(eq(files.jobId, job.id), isNull(files.removeAt)));
    if (job.status === "received") {
      await tx.update(jobs).set({ status: "cancelled", closedAt: now, changedAt: now }).where(eq(jobs.id, job.id));
      await log(tx, job.id, "customer_cancelled");
    } else if (job.status !== "draft") {
      await log(tx, job.id, "customer_deleted_files");
    }
    return job.id;
  });
}

// ---------------------------------------------------------------- shop: reading

/** Really part of the job, as opposed to picked and dropped again before sending. */
const wasSent = (f: FileRow, job: Pick<Job, "submittedAt">) => f.parts > 0 && !(f.removeAt && f.removeAt <= job.submittedAt!);

/** Expiry is enforced here, on every read, whether or not the sweeper has been round yet. */
const readable = (f: FileRow, job: Pick<Job, "expiresAt">) => !f.removeAt && !f.deletedAt && job.expiresAt > new Date();

function view(job: Job, list: FileRow[]) {
  return {
    id: job.id,
    kind: job.kind,
    status: job.status,
    code: job.code!,
    serviceName: job.serviceName,
    customerName: job.customerName,
    customerPhone: job.customerPhone,
    note: job.note,
    shopNote: job.shopNote,
    estimate: job.estimate,
    amount: job.amount,
    paidBy: job.paidBy,
    submittedAt: job.submittedAt!.toISOString(),
    closedAt: job.closedAt?.toISOString() ?? null,
    expiresAt: job.expiresAt.toISOString(),
    purged: job.purgedAt !== null,
    files: list
      .filter((f) => f.jobId === job.id && wasSent(f, job))
      .map((f) => ({
        id: f.id,
        name: f.name,
        type: f.type,
        size: f.size,
        pages: f.pages,
        locked: f.locked,
        color: f.color,
        duplex: f.duplex,
        copies: f.copies,
        range: f.range,
        print: f.printState && { state: f.printState, note: f.printNote, at: f.printAt!.toISOString() },
        gone: !readable(f, job),
      })),
  };
}
export type JobView = ReturnType<typeof view>;

async function views(where: SQL | undefined, order: SQL, limit: number): Promise<JobView[]> {
  const db = await getDb();
  const rows = await db.select().from(jobs).where(and(ne(jobs.status, "draft"), where)).orderBy(order).limit(limit);
  if (!rows.length) return [];
  const list = await db
    .select()
    .from(files)
    .where(inArray(files.jobId, rows.map((j) => j.id)))
    .orderBy(asc(files.position));
  return rows.map((j) => view(j, list));
}

export const listQueue = (shopId: string) =>
  views(and(eq(jobs.shopId, shopId), inArray(jobs.status, ACTIVE)), asc(jobs.submittedAt), 300);

/**
 * A fingerprint of everything the open list shows, and of the job on the screen even if it is finished.
 * The database works it out, so asking about a list that has not changed costs a few bytes and not all its rows.
 */
export async function queueStamp(shopId: string, openId?: string): Promise<string> {
  const db = await getDb();
  const row = sql`${jobs}::text || (${jobs.expiresAt} <= now())::text || coalesce(${files}::text, '')`;
  const [found] = await db
    .select({ stamp: sql<string>`md5(coalesce(string_agg(${row}, '' order by ${jobs.id}, ${files.id}), ''))` })
    .from(jobs)
    .leftJoin(files, eq(files.jobId, jobs.id))
    .where(and(eq(jobs.shopId, shopId), or(inArray(jobs.status, ACTIVE), openId ? eq(jobs.id, openId) : undefined)));
  return found!.stamp;
}

/** Finds jobs of any status by number, file, service, customer or internal id. */
export function searchJobs(shopId: string, q: string) {
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const inFiles = sql`exists (select 1 from ${files} where ${files.jobId} = ${jobs.id} and ${files.name} ilike ${like})`;
  const match = /^\d{1,4}$/.test(q)
    ? ilike(jobs.code, `${q}%`)
    : or(inFiles, ilike(jobs.serviceName, like), ilike(jobs.customerName, like), ilike(jobs.customerPhone, like), sql`${jobs.id}::text = ${q.toLowerCase()}`);
  return views(and(eq(jobs.shopId, shopId), match), desc(jobs.submittedAt), 20);
}

export async function getJob(shopId: string, jobId: string) {
  const [job] = await views(and(eq(jobs.shopId, shopId), eq(jobs.id, jobId)), desc(jobs.submittedAt), 1);
  if (!job) return null;
  const db = await getDb();
  const history = await db
    .select({ type: events.type, at: events.createdAt })
    .from(events)
    .where(eq(events.jobId, jobId))
    .orderBy(asc(events.id));
  return { ...job, events: history.map((e) => ({ type: e.type, at: e.at.toISOString() })) };
}
export type JobDetail = NonNullable<Awaited<ReturnType<typeof getJob>>>;

/** One file for the signed-in shop, as a stream of its parts. null when it is not theirs or is gone. */
export async function openFile(shopId: string, fileId: string) {
  const db = await getDb();
  const [row] = await db
    .select({ file: files, job: jobs })
    .from(files)
    .innerJoin(jobs, eq(jobs.id, files.jobId))
    .where(and(eq(files.id, fileId), eq(files.shopId, shopId), ne(jobs.status, "draft")));
  if (!row || !readable(row.file, row.job)) return null;
  const { file, job } = row;
  let part = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (part >= partCount(file.size)) return controller.close();
      controller.enqueue(await storage().get(partKey(file, part++)));
    },
  });
  return { file, code: job.code!, body };
}

// ---------------------------------------------------------------- shop: working

export type PaidBy = "cash" | "upi" | "other";
/** `paidBy: null` means the money is still owed. */
export type Bill = { amount: number | null; shopNote: string; paidBy: PaidBy | null };

/**
 * Moves a job from the status the screen was showing. If somebody else moved it first, nothing happens
 * and false comes back, so two people at the counter never print the same job twice.
 * A bill given along with it is saved in the same step, so a finished job never loses its payment.
 */
export async function moveJob(shop: Shop, jobId: string, from: Status, to: Exclude<Status, "draft" | "expired">, bill?: Bill): Promise<boolean> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [job] = await tx.select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.shopId, shop.id))).for("update");
    if (!job || job.status === "draft" || job.status !== from || job.purgedAt) return false;
    const now = new Date();
    const open = isActive(to);
    await tx
      .update(jobs)
      .set({
        status: to,
        changedAt: now,
        closedAt: open ? null : now,
        expiresAt: open ? waitingUntil(shop, job.kind, now) : doneUntil(shop, now),
        // Taking a finished job back also takes back its payment, so the day's total stays true.
        ...(open && !isActive(from) ? { paidBy: null, paidAt: null } : {}),
        ...(bill && { ...bill, paidAt: bill.paidBy ? now : null }),
      })
      .where(eq(jobs.id, jobId));
    await log(tx, jobId, open && !isActive(from) ? "reopened" : to);
    if (bill?.paidBy) await log(tx, jobId, `paid_${bill.paidBy}`);
    return true;
  });
}

/** Saves price and private note. Leave `paidBy` out to keep whatever payment is already recorded. */
export async function saveBill(shop: Shop, jobId: string, bill: Omit<Bill, "paidBy"> & { paidBy?: PaidBy | null }) {
  const db = await getDb();
  const paid = bill.paidBy === undefined ? {} : { paidBy: bill.paidBy, paidAt: bill.paidBy ? new Date() : null };
  const rows = await db
    .update(jobs)
    .set({ amount: bill.amount, shopNote: bill.shopNote, ...paid })
    .where(and(eq(jobs.id, jobId), eq(jobs.shopId, shop.id), ne(jobs.status, "draft")))
    .returning({ id: jobs.id });
  if (rows.length && bill.paidBy) await db.insert(events).values({ jobId, type: `paid_${bill.paidBy}` });
  return rows.length > 0;
}

/** Deletes one file, or all of a job's files when no file is named. */
export async function shopDeleteFiles(shopId: string, jobId: string, fileId?: string) {
  const db = await getDb();
  const rows = await db
    .update(files)
    .set({ removeAt: new Date() })
    .where(and(eq(files.shopId, shopId), eq(files.jobId, jobId), isNull(files.removeAt), fileId ? eq(files.id, fileId) : undefined))
    .returning({ id: files.id });
  if (rows.length) await db.insert(events).values({ jobId, type: "shop_deleted_files" });
}

// ---------------------------------------------------------------- shop: history

export type Period = { from: Date; to: Date };
export type PaidFilter = PaidBy | "due";

/** Jobs that were finished or paid for in the period, newest first. */
export function listHistory(shopId: string, { from, to }: Period, filter: { q?: string; status?: Status; paid?: PaidFilter }) {
  const like = filter.q && `%${filter.q.replace(/[\\%_]/g, "\\$&")}%`;
  return views(
    and(
      eq(jobs.shopId, shopId),
      or(and(gte(jobs.closedAt, from), lt(jobs.closedAt, to)), and(gte(jobs.paidAt, from), lt(jobs.paidAt, to))),
      filter.status && eq(jobs.status, filter.status),
      filter.paid === "due"
        ? and(eq(jobs.status, "completed"), isNull(jobs.paidBy), sql`${jobs.amount} > 0`)
        : filter.paid && eq(jobs.paidBy, filter.paid),
      like
        ? or(
            ilike(jobs.code, like),
            ilike(jobs.serviceName, like),
            ilike(jobs.customerName, like),
            ilike(jobs.shopNote, like),
            sql`exists (select 1 from ${files} where ${files.jobId} = ${jobs.id} and ${files.name} ilike ${like})`,
          )
        : undefined,
    ),
    desc(sql`coalesce(${jobs.closedAt}, ${jobs.paidAt})`),
    300,
  );
}

/** Money counts on the day it was handed over, which is what a cash drawer has to match. */
export async function totals(shopId: string, { from, to }: Period) {
  const db = await getDb();
  const paidIn = (by: PaidBy) =>
    sql<number>`coalesce(sum(${jobs.amount}) filter (where ${jobs.paidBy} = ${by} and ${jobs.paidAt} >= ${from.toISOString()} and ${jobs.paidAt} < ${to.toISOString()}), 0)`.mapWith(Number);
  const closedIn = sql`${jobs.status} = 'completed' and ${jobs.closedAt} >= ${from.toISOString()} and ${jobs.closedAt} < ${to.toISOString()}`;
  const [row] = await db
    .select({
      done: sql<number>`count(*) filter (where ${closedIn})`.mapWith(Number),
      cash: paidIn("cash"),
      upi: paidIn("upi"),
      other: paidIn("other"),
      due: sql<number>`coalesce(sum(${jobs.amount}) filter (where ${closedIn} and ${jobs.paidBy} is null), 0)`.mapWith(Number),
    })
    .from(jobs)
    .where(eq(jobs.shopId, shopId));
  return row!;
}
