import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, notInArray, sql } from "drizzle-orm";
import { getComputer, printerView } from "./computers.ts";
import { computers, files, getDb, jobs, shops, type Computer, type FileRow, type Shop, type Tx } from "./db/index.ts";
import { asleep, resting } from "./hours.ts";
import { moveJob, openFile } from "./jobs.ts";
import type { FileType } from "./limits.ts";
import { pagesInRange } from "./price.ts";
import { APP, AUTO, isPrinting, obstacle, PROGRAM, type Printer, type PrintNote } from "./printer.ts";
import { listenAt } from "./wake.ts";

// From the press on Print to paper. Files stand in line in the database, and the program on the shop's computer takes
// them one after another. Nothing is ever printed twice without a second press.

/** Still there and part of the job. */
const present = and(isNull(files.removeAt), isNull(files.deletedAt));
const inJob = (jobId: string) => and(eq(files.jobId, jobId), present);

/**
 * One press of the button: the whole job, or one file of it. After a failure it sends only what is still missing, and
 * after a success everything again. False when nothing could be sent, for example because it is already printing.
 */
export async function printJob(shop: Shop, jobId: string, fileId?: string): Promise<boolean> {
  const computer = await getComputer(shop.id);
  if (!computer) return false;
  const to = printerView(computer, shop.hours);
  const db = await getDb();
  const sent = await db.transaction(async (tx) => {
    const [job] = await tx.select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.shopId, shop.id))).for("update");
    if (!job || ["draft", "cancelled", "expired"].includes(job.status) || job.expiresAt <= new Date()) return false;
    const list = await tx.select().from(files).where(inJob(jobId));
    const missing = list.filter((f) => f.printState !== "done");
    const wanted = fileId ? list.filter((f) => f.id === fileId) : missing.length ? missing : list;
    const ids = wanted.filter((f) => !isPrinting(f.printState ?? undefined) && !obstacle(f, to)).map((f) => f.id);
    if (!ids.length) return false;
    await tx.update(files).set({ printState: "waiting", printNote: null, printAt: new Date() }).where(inArray(files.id, ids));
    return true;
  });
  if (sent) await moveJob(shop, jobId, "received", "processing");
  return sent;
}

/** What is only waiting never prints. What is printing is stopped as soon as the computer hears of it. */
export async function stopJob(shop: Shop, jobId: string) {
  const db = await getDb();
  const mine = and(eq(files.jobId, jobId), eq(files.shopId, shop.id));
  await db.update(files).set({ printState: "failed", printNote: "stopped" }).where(and(mine, eq(files.printState, "waiting")));
  await db.update(files).set({ printState: "stopping" }).where(and(mine, eq(files.printState, "printing")));
  const list = await db.select({ state: files.printState }).from(files).where(mine);
  if (list.length && list.every((f) => f.state === null || f.state === "failed")) await moveJob(shop, jobId, "processing", "received"); // nothing came out
}

/**
 * Finished jobs whose paper is not coming, newest first. The shop took the money while it was still printing, so they are
 * no longer on the list. A job that was stopped by hand is no news.
 */
export async function unprinted(shopId: string): Promise<{ id: string; code: string; note: PrintNote }[]> {
  const db = await getDb();
  const rows = await db
    .select({ id: jobs.id, code: jobs.code, note: files.printNote })
    .from(files)
    .innerJoin(jobs, eq(jobs.id, files.jobId))
    .where(
      and(
        eq(files.shopId, shopId),
        eq(jobs.status, "completed"),
        gt(files.printAt, sql`now() - interval '2 hours'`),
        inArray(files.printState, ["printing", "failed"]),
        ne(files.printNote, "stopped"),
      ),
    )
    .orderBy(desc(files.printAt));
  return rows.filter((row, i) => rows.findIndex((r) => r.id === row.id) === i).map((r) => ({ id: r.id, code: r.code!, note: r.note! }));
}

export async function printTest(shopId: string, which: "bw" | "color") {
  const db = await getDb();
  await db.update(computers).set({ test: { which, state: "waiting", note: null, at: new Date().toISOString() } }).where(eq(computers.shopId, shopId));
}

/** For shops that switched it on: a small, plain job prints as soon as it arrives. Everything else waits for a click. */
export async function printByItself(shopId: string, token: string): Promise<boolean> {
  const db = await getDb();
  const [row] = await db
    .select({ job: jobs, computer: computers, shop: shops })
    .from(jobs)
    .innerJoin(shops, eq(shops.id, jobs.shopId))
    .innerJoin(computers, eq(computers.shopId, jobs.shopId))
    .where(and(eq(jobs.shopId, shopId), eq(jobs.token, token), eq(jobs.status, "received"), eq(computers.auto, true)));
  if (!row || row.job.note || asleep(row.shop.hours)) return false;
  const to = printerView(row.computer, row.shop.hours);
  const list = await db.select().from(files).where(inJob(row.job.id));
  if (!to.online || !list.length || list.some((f) => f.pages === null || obstacle(f, to))) return false;
  const pages = list.reduce((sum, f) => sum + f.copies * (f.range ? pagesInRange(f.range, f.pages) : f.pages!), 0);
  if (pages > AUTO.pages) return false;
  // Anybody can send jobs to a code on a wall. A pile that nobody collects is a sign of somebody playing.
  const pile = await db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.shopId, shopId), eq(jobs.kind, "print"), inArray(jobs.status, ["processing", "ready"]))).limit(AUTO.uncollected);
  return pile.length < AUTO.uncollected && printJob(row.shop, row.job.id);
}

// ---------------------------------------------------------------- the program

export type Ask = {
  version: string;
  printers?: Printer[];
  /** Its first question since it was started. */
  fresh?: boolean;
  /** It hears wakeShop(). */
  listening: boolean;
  /** It can take a file now. */
  ready: boolean;
  /** Every file it has and has not reported as over. */
  holding?: string[];
  reports: { file: string; state: "printing" | "done" | "failed"; note: PrintNote | null; pages?: number }[];
};
export type Work = {
  file: string;
  type: FileType | "test";
  printer: string;
  color: boolean;
  duplex: boolean;
  copies: number;
  range: string | null;
  /** What the shop was shown. It came from the customer's phone, so the program counts for itself before it prints. */
  pages: number | null;
  title: string;
  slip: { code: string; text: string } | null;
};
export type Answer = { shop: string | null; next: number; stop: string[]; work: Work | null; listen: { url: string; topic: string } | null; version: string };

const LATE_MS = 10 * 60_000;
const newest = (computer: Computer) => (computer.system === "android" ? APP : PROGRAM).version;

/** The program says what became of its files and gets the next one. */
export async function work(computer: Computer, shop: Shop | null, ask: Ask): Promise<Answer> {
  const db = await getDb();
  const seen = { seenAt: new Date(), version: ask.version, ...(ask.printers && { printers: ask.printers }) };
  if (!shop) {
    await db.update(computers).set(seen).where(eq(computers.id, computer.id));
    return { shop: null, next: 3, stop: [], work: null, listen: null, version: newest(computer) };
  }

  const mine = eq(files.shopId, shop.id);
  const touched = new Set<string>();
  const { given, stop } = await db.transaction(async (tx) => {
    const [now] = await tx.select().from(computers).where(eq(computers.id, computer.id)).for("update");
    if (!now) return { given: null, stop: [] }; // disconnected this very moment
    let test = now.test;

    if (ask.fresh) {
      await tx.update(files).set({ printState: "failed", printNote: "restarted" }).where(and(mine, inArray(files.printState, ["printing", "stopping"])));
      if (test && isPrinting(test.state)) test = { ...test, state: "failed", note: "restarted" };
    }
    for (const { file, state, note, pages } of ask.reports) {
      if (file === "test") {
        if (test?.state === "printing") test = { ...test, state, note };
      } else if (state === "printing") {
        await tx.update(files).set({ printNote: note }).where(and(mine, eq(files.id, file), eq(files.printState, "printing")));
      } else {
        const over = await tx
          .update(files)
          .set({ printState: state, printNote: note, ...(pages && { pages }) })
          .where(and(mine, eq(files.id, file), inArray(files.printState, ["printing", "stopping"])))
          .returning({ jobId: files.jobId });
        if (state === "done") over.forEach((f) => touched.add(f.jobId));
      }
    }
    // What it does not hold never reached it: the internet failed while the last answer was on its way.
    if (ask.holding) {
      const lost = and(mine, notInArray(files.id, ask.holding.filter((file) => file !== "test")));
      await tx.update(files).set({ printState: "waiting" }).where(and(lost, eq(files.printState, "printing")));
      await tx.update(files).set({ printState: "failed", printNote: "stopped" }).where(and(lost, eq(files.printState, "stopping")));
      if (test?.state === "printing" && !ask.holding.includes("test")) test = { ...test, state: "waiting" };
    }
    // It was switched off when somebody pressed Print. By now they have found another way.
    if (Date.now() - now.seenAt.getTime() > LATE_MS) {
      await tx.update(files).set({ printState: "failed", printNote: "late" }).where(and(mine, eq(files.printState, "waiting"), lt(files.printAt, new Date(Date.now() - LATE_MS))));
      if (test?.state === "waiting") test = { ...test, state: "failed", note: "late" };
    }

    const fits = { ...now, ...seen };
    let given: Work | null = null;
    if (ask.ready && test?.state === "waiting") {
      const { [test.which]: printer } = printerView(fits, shop.hours);
      test = printer ? { ...test, state: "printing" } : { ...test, state: "failed", note: "no_printer" };
      if (printer) given = { file: "test", type: "test", printer: printer.name, color: test.which === "color", duplex: false, copies: 1, range: null, pages: 1, title: "WeDesk test page", slip: null };
    }
    if (ask.ready) given ??= await handOut(tx, fits, shop);
    await tx.update(computers).set({ ...seen, test }).where(eq(computers.id, computer.id));
    const stop = await tx.select({ id: files.id }).from(files).where(and(mine, eq(files.printState, "stopping")));
    return { given, stop: stop.map((f) => f.id) };
  });

  // The last page of a job is out: the customer's phone says "ready" without anybody pressing anything.
  for (const jobId of touched) {
    const list = await db.select({ state: files.printState }).from(files).where(inJob(jobId));
    if (list.length && list.every((f) => f.state === "done")) await moveJob(shop, jobId, "processing", "ready");
  }
  return { shop: shop.name, next: given ? 0 : await pause(shop, ask.listening), stop, work: given, listen: listenAt(computer.id), version: newest(computer) };
}

/** The file that has been waiting longest, or null. One that no longer fits any printer is marked and passed over. */
async function handOut(tx: Tx, computer: Computer, shop: Shop): Promise<Work | null> {
  for (;;) {
    const [next] = await tx
      .select({ file: files, job: jobs })
      .from(files)
      .innerJoin(jobs, eq(jobs.id, files.jobId))
      .where(and(eq(files.shopId, shop.id), eq(files.printState, "waiting"), present, gt(jobs.expiresAt, sql`now()`), notInArray(jobs.status, ["cancelled", "expired"])))
      .orderBy(asc(files.printAt), asc(jobs.submittedAt), asc(files.position))
      .limit(1);
    if (!next) return null;
    const { file, job } = next;
    const to = printerView(computer, shop.hours);
    const why = obstacle(file, to);
    if (why) {
      const note = why === "locked" || why === "one_side" ? why : "no_printer";
      await tx.update(files).set({ printState: "failed", printNote: note }).where(eq(files.id, file.id));
      continue;
    }
    await tx.update(files).set({ printState: "printing" }).where(eq(files.id, file.id));
    const list = await tx.select().from(files).where(inJob(job.id)).orderBy(asc(files.position));
    return {
      file: file.id,
      type: file.type,
      printer: (file.color ? to.color : to.bw)!.name,
      color: file.color,
      duplex: file.duplex,
      copies: file.copies,
      range: file.range,
      pages: file.pages,
      // Everybody in the shop can read Windows' print queue, so it names no person and no document.
      title: `WeDesk ${job.code}${list.length > 1 ? `, ${list.findIndex((f) => f.id === file.id) + 1} of ${list.length}` : ""}`,
      slip: computer.slip && startsJob(file, list) ? { code: job.code!, text: `${list.length} ${list.length === 1 ? "file" : "files"}, ${clock(job.submittedAt!)}` } : null,
    };
  }
}

/** The first file of a press that covers the whole job. One page printed again needs no slip. */
const startsJob = (file: FileRow, list: FileRow[]) => file.id === list[0]!.id && list.every((f) => f.printAt?.getTime() === file.printAt!.getTime());
const clock = (at: Date) => at.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });

/**
 * Seconds until it should ask again. Every question counts towards the free hosting plan.
 * ponytail: without Realtime a busy shop costs up to 200,000 questions a month. Set SUPABASE_PUBLISHABLE_KEY.
 */
async function pause(shop: Shop, listening: boolean): Promise<number> {
  const db = await getDb();
  if (resting(shop.hours)) {
    // Whoever has served somebody within the last hour is still there, whatever the shop's hours say.
    const [late] = await db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.shopId, shop.id), inArray(jobs.status, ["processing", "ready", "completed"]), gt(jobs.changedAt, sql`now() - interval '1 hour'`))).limit(1);
    if (!late) return 300;
  }
  if (listening) return 60;
  const [waiting] = await db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.shopId, shop.id), eq(jobs.kind, "print"), eq(jobs.status, "received"))).limit(1);
  return waiting ? 5 : 20;
}

/** The bytes of a file, only for the computer that is printing it. */
export async function openPrinting(shopId: string, fileId: string) {
  const found = await openFile(shopId, fileId);
  return found?.file.printState === "printing" ? found : null;
}
