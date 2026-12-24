// Runs on an in-memory Postgres. Set TEST_DATABASE_URL to run the same tests on a real server.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { eq, sql } from "drizzle-orm";

const DATA = mkdtempSync(path.join(tmpdir(), "wedesk-test-"));
process.env.DATA_DIR = DATA;
process.env.PGLITE_DIR = "memory://";
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else delete process.env.DATABASE_URL;
delete process.env.S3_ENDPOINT;

const { getDb, files, jobs, MIGRATIONS, sessions, shops } = await import("../src/lib/db/index.ts");
const auth = await import("../src/lib/auth.ts");
const J = await import("../src/lib/jobs.ts");
const S = await import("../src/lib/shops.ts");
const { cleanup, purgeJob } = await import("../src/lib/cleanup.ts");
const { allow, caller } = await import("../src/lib/ratelimit.ts");
const { PART_BYTES } = await import("../src/lib/limits.ts");
const { setStorage, storage } = await import("../src/lib/storage.ts");
const { istDate, istDayRange } = await import("../src/lib/hours.ts");
const { AppError } = await import("../src/lib/errors.ts");

before(async () => {
  if (!process.env.DATABASE_URL) return;
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  await migrate((await getDb()) as never, { migrationsFolder: MIGRATIONS });
});
after(() => {
  rmSync(DATA, { recursive: true, force: true });
  setImmediate(() => process.exit()); // the database pool would otherwise keep the process open
});

let n = 0;
const unique = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

async function makeShop(patch: Parameters<typeof S.updateShop>[1] = {}) {
  const slug = `shop-${unique()}`;
  const made = await auth.register({ email: `${slug}@example.test`, password: "correct horse", shopName: "Test", slug });
  assert.ok("userId" in made);
  const shop = (await S.findShop(slug))!;
  if (Object.keys(patch).length) await S.updateShop(shop.id, patch);
  return { userId: made.userId!, email: `${slug}@example.test`, shop: (await S.findShop(slug))! };
}

/** A believable PDF of an exact size. */
function pdf(size: number, mark = "a") {
  const b = new Uint8Array(size).fill(mark.charCodeAt(0));
  b.set(Buffer.from("%PDF-1.4\n"));
  return b;
}
const meta = (size: number, name = "Admit card.pdf") => ({ name, type: "pdf" as const, size, pages: 2, locked: false });
const choice = (id: string) => ({ id, color: false, duplex: false, copies: 1, range: null });
const fails = (code: string) => (e: unknown) => e instanceof AppError && e.code === code;

async function upload(fileId: string, token: string, bytes: Uint8Array) {
  for (let p = 0; p * PART_BYTES < bytes.length; p++) await J.putPart(fileId, token, p, bytes.subarray(p * PART_BYTES, (p + 1) * PART_BYTES));
}
async function sendJob(shopId: string, bytes = pdf(2000), name?: string) {
  const draft = await J.addFiles(shopId, null, [meta(bytes.length, name)]);
  await upload(draft.ids[0]!, draft.token, bytes);
  const { code } = await J.submitPrint(shopId, draft.token, { files: [choice(draft.ids[0]!)], note: "" });
  const [job] = await (await getDb()).select().from(jobs).where(eq(jobs.token, draft.token));
  return { token: draft.token, code, fileId: draft.ids[0]!, jobId: job!.id };
}
const onDisk = (shopId: string, jobId: string) => {
  const dir = path.join(DATA, "files", "shops", shopId, jobId);
  return existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length : 0;
};
const expire = async (jobId: string, ago = "1 hour") =>
  (await getDb()).update(jobs).set({ expiresAt: sql`now() - ${ago}::interval` }).where(eq(jobs.id, jobId));

test("accounts: sign-up, login, devices, password change", async () => {
  const { email, userId, shop } = await makeShop();
  const again = await auth.register({ email, password: "correct horse", shopName: "X", slug: `other-${unique()}` });
  assert.deepEqual(again, { error: "email_taken" });
  const slug = await auth.register({ email: `${unique()}@example.test`, password: "correct horse", shopName: "X", slug: shop.slug });
  assert.deepEqual(slug, { error: "slug_taken" });

  assert.equal(await auth.checkLogin(email, "correct horse"), userId);
  assert.equal(await auth.checkLogin(email, "wrong"), null);
  assert.equal(await auth.checkLogin("nobody@example.test", "correct horse"), null);
  assert.equal(await auth.verifyPassword("", "s1$$"), false, "a damaged hash matches nothing");

  const pc = await auth.createSession(userId, "PC");
  const phone = await auth.createSession(userId, "Phone");
  const session = (await auth.readSession(pc))!;
  assert.equal(session.shop.id, shop.id);
  assert.equal(await auth.readSession("made-up-token"), null);
  assert.equal(await auth.readSession(session.id), null, "the stored hash is not a usable token");

  assert.equal(await auth.changePassword(session, "wrong", "new password"), false);
  assert.equal(await auth.changePassword(session, "correct horse", "new password"), true);
  assert.ok(await auth.readSession(pc), "this device stays signed in");
  assert.equal(await auth.readSession(phone), null, "others are signed out");
  assert.equal(await auth.checkLogin(email, "correct horse"), null);

  await (await getDb()).update(sessions).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(sessions.id, session.id));
  assert.equal(await auth.readSession(pc), null, "expired sessions stop working");
});

test("password reset works once and signs everyone out", async () => {
  const { email, userId } = await makeShop();
  const open = await auth.createSession(userId, "PC");
  assert.equal(await auth.startReset("nobody@example.test"), null);
  const token = (await auth.startReset(email))!;
  assert.equal(await auth.finishReset("wrong-token", "brand new pass"), false);
  assert.equal(await auth.finishReset(token, "brand new pass"), true);
  assert.equal(await auth.finishReset(token, "second try"), false);
  assert.equal(await auth.readSession(open), null);
  assert.equal(await auth.checkLogin(email, "brand new pass"), userId);
});

test("a large file arrives in parts, survives a lost answer, and streams back whole", async () => {
  const { shop } = await makeShop();
  const bytes = pdf(PART_BYTES * 2 + 123);
  bytes[PART_BYTES] = 1;
  bytes[PART_BYTES * 2] = 2;
  const { token, ids } = await J.addFiles(shop.id, null, [meta(bytes.length)]);
  const id = ids[0]!;
  const part = (p: number) => bytes.subarray(p * PART_BYTES, (p + 1) * PART_BYTES);

  assert.deepEqual(await J.putPart(id, token, 0, part(0)), { received: 1, done: false });
  assert.deepEqual(await J.putPart(id, token, 0, part(0)), { received: 1, done: false }, "repeating a part is harmless");
  assert.deepEqual(await J.putPart(id, token, 2, part(2)), { received: 1, done: false }, "skipping ahead is not stored");
  await assert.rejects(J.putPart(id, token, 1, part(1).subarray(0, 10)), fails("bad_input"));
  await assert.rejects(J.putPart(id, "someone-elses-token", 1, part(1)), fails("not_found"));

  // Browser closed half way: this must never become a job.
  await assert.rejects(J.submitPrint(shop.id, token, { files: [choice(id)], note: "" }), fails("incomplete"));
  assert.equal((await J.listQueue(shop.id)).length, 0);

  await J.putPart(id, token, 1, part(1));
  assert.deepEqual(await J.putPart(id, token, 2, part(2)), { received: 3, done: true });
  const sent = await J.submitPrint(shop.id, token, { files: [{ ...choice(id), copies: 3, range: "1 to 2" }], note: "spiral" });
  assert.match(sent.code, /^[1-9]\d{3}$/);
  assert.deepEqual(await J.submitPrint(shop.id, token, { files: [choice(id)], note: "" }), sent, "a double tap makes one job");
  await assert.rejects(J.putPart(id, token, 0, part(0)), fails("draft_expired"), "nothing can be replaced after sending");

  const [job] = await J.listQueue(shop.id);
  assert.equal(job!.note, "spiral");
  assert.equal(job!.files[0]!.copies, 3);
  assert.equal(job!.files[0]!.range, "1-2");
  const opened = (await J.openFile(shop.id, id))!;
  assert.deepEqual(new Uint8Array(await new Response(opened.body).arrayBuffer()), bytes);
});

test("files are judged by content, and limits hold", async () => {
  const { shop } = await makeShop();
  const exe = new Uint8Array(500).fill(77);
  const a = await J.addFiles(shop.id, null, [meta(500, "photo.pdf"), meta(700)]);
  await assert.rejects(J.putPart(a.ids[0]!, a.token, 0, exe), fails("bad_type"));
  const png = new Uint8Array(700);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  await J.putPart(a.ids[1]!, a.token, 0, png);
  await J.submitPrint(shop.id, a.token, { files: [choice(a.ids[1]!)], note: "" });
  const [job] = await J.listQueue(shop.id);
  assert.equal(job!.files.length, 1, "the rejected file is not shown to the shop");
  assert.equal(job!.files[0]!.type, "png", "the true type wins over the name");

  await assert.rejects(J.addFiles(shop.id, null, Array.from({ length: 6 }, () => meta(10))), fails("too_many_files"));
  await assert.rejects(J.addFiles(shop.id, null, Array.from({ length: 3 }, () => meta(10 * 1024 * 1024))), fails("job_too_big"));
  const b = await J.addFiles(shop.id, null, Array.from({ length: 4 }, () => meta(10)));
  await assert.rejects(J.addFiles(shop.id, b.token, [meta(10), meta(10)]), fails("too_many_files"), "counted across requests");
});

test("many customers at once get separate jobs and different numbers", async () => {
  const { shop } = await makeShop();
  const sent = await Promise.all(Array.from({ length: 12 }, (_, i) => sendJob(shop.id, pdf(3000, String.fromCharCode(97 + i)), `file-${i}.pdf`)));
  assert.equal(new Set(sent.map((s) => s.code)).size, 12);
  for (const [i, s] of sent.entries()) {
    const f = (await J.openFile(shop.id, s.fileId))!;
    assert.equal(f.file.name, `file-${i}.pdf`);
    assert.deepEqual(new Uint8Array(await new Response(f.body).arrayBuffer()), pdf(3000, String.fromCharCode(97 + i)));
  }
});

test("a number in use is never handed out twice", async () => {
  const { shop } = await makeShop();
  const db = await getDb();
  // Leave exactly 1100 of the 9000 numbers free, then draw. Any repeat would break the unique index.
  await db.execute(sql`insert into jobs (shop_id, kind, status, code, code_active, token, submitted_at, expires_at)
    select ${shop.id}, 'service', 'received', g::text, true, ${shop.id} || g, now(), now() + interval '1 day' from generate_series(1000, 8899) g`);
  for (let i = 0; i < 8; i++) assert.ok(Number((await sendJob(shop.id)).code) >= 8900);
  await assert.rejects(
    db.insert(jobs).values({ shopId: shop.id, kind: "service", status: "received", code: "1000", codeActive: true, token: unique(), expiresAt: new Date() }),
    "the database itself refuses a duplicate",
  );
  const other = await makeShop();
  await db.insert(jobs).values({ shopId: other.shop.id, kind: "service", status: "received", code: "1000", codeActive: true, token: unique(), submittedAt: new Date(), expiresAt: new Date() });
});

test("one shop cannot see or touch another shop's work", async () => {
  const a = await makeShop();
  const b = await makeShop();
  const mine = await sendJob(a.shop.id);
  await S.addServices(a.shop.id, [{ name: "PAN card" }]);
  const [service] = await S.listServices(a.shop.id);

  assert.equal(await J.getJob(b.shop.id, mine.jobId), null);
  assert.equal(await J.openFile(b.shop.id, mine.fileId), null);
  assert.equal((await J.searchJobs(b.shop.id, mine.code)).length, 0);
  assert.equal((await J.searchJobs(b.shop.id, mine.jobId)).length, 0);
  assert.equal(await J.moveJob(b.shop, mine.jobId, "received", "cancelled"), false);
  assert.equal(await J.saveBill(b.shop, mine.jobId, { amount: 1, shopNote: "x", paidBy: "cash" }), false);
  await J.shopDeleteFiles(b.shop.id, mine.jobId);
  await S.updateService(b.shop.id, service!.id, { name: "Hacked" });
  await S.deleteService(b.shop.id, service!.id);
  assert.equal(await S.getService(b.shop.id, service!.id), null);
  assert.equal(await J.customerJob(b.shop.id, mine.token), null);
  assert.equal(await J.lookupCode(b.shop.id, mine.code), null);
  await assert.rejects(J.requestService(b.shop.id, service!.id, { name: "", phone: "", note: "" }), fails("not_found"));
  await assert.rejects(J.addFiles(b.shop.id, mine.token, [meta(10)]), fails("draft_expired"));

  const still = (await J.getJob(a.shop.id, mine.jobId))!;
  assert.equal(still.status, "received");
  assert.equal(still.amount, null);
  assert.ok(await J.openFile(a.shop.id, mine.fileId));
  assert.equal((await S.getService(a.shop.id, service!.id))!.name, "PAN card");

  // The database also refuses a file that points across shops.
  const db = await getDb();
  await assert.rejects(db.insert(files).values({ shopId: b.shop.id, jobId: mine.jobId, name: "x", type: "pdf", size: 1 }));
});

test("expired files are unreadable at once and really deleted soon after", async () => {
  const { shop } = await makeShop();
  const job = await sendJob(shop.id, pdf(PART_BYTES + 5));
  assert.equal(onDisk(shop.id, job.jobId), 2);

  await expire(job.jobId, "1 minute");
  assert.equal(await J.openFile(shop.id, job.fileId), null, "no waiting for the sweeper");
  await cleanup();
  assert.equal(onDisk(shop.id, job.jobId), 2, "a download that is still running gets ten minutes");

  await expire(job.jobId, "11 minutes");
  await cleanup();
  assert.equal(onDisk(shop.id, job.jobId), 0);
  const after = (await J.getJob(shop.id, job.jobId))!;
  assert.equal(after.status, "expired");
  assert.equal(after.purged, true);
  assert.ok(after.events.some((e) => e.type === "files_deleted"));
  assert.equal(await J.lookupCode(shop.id, job.code), null, "the number is free again");
  assert.deepEqual(await cleanup(), { deleted: 0, failed: 0, more: false }, "running again changes nothing");

  const db = await getDb();
  await db.update(jobs).set({ closedAt: sql`now() - interval '31 days'` }).where(eq(jobs.id, job.jobId));
  await cleanup();
  assert.equal(await J.getJob(shop.id, job.jobId), null, "details go after 30 days");
});

test("abandoned uploads disappear completely", async () => {
  const { shop } = await makeShop();
  const { token, ids } = await J.addFiles(shop.id, null, [meta(PART_BYTES * 2)]);
  await J.putPart(ids[0]!, token, 0, pdf(PART_BYTES));
  const db = await getDb();
  const [draft] = await db.select().from(jobs).where(eq(jobs.token, token));
  assert.equal(onDisk(shop.id, draft!.id), 1);
  await expire(draft!.id);
  await cleanup();
  assert.equal(onDisk(shop.id, draft!.id), 0);
  assert.equal((await db.select().from(jobs).where(eq(jobs.id, draft!.id))).length, 0);
});

test("a failed deletion is written down and tried again", async () => {
  const { shop } = await makeShop();
  const job = await sendJob(shop.id);
  await expire(job.jobId);
  const real = storage();
  setStorage({ ...real, remove: () => Promise.reject(new Error("bucket is down")) });
  const first = await cleanup();
  assert.equal(first.failed >= 1, true);
  const db = await getDb();
  const row = async () => (await db.select().from(files).where(eq(files.id, job.fileId)))[0]!;
  assert.match((await row()).deleteError!, /bucket is down/);
  assert.equal((await row()).deleteAttempts, 1);
  assert.ok((await row()).retryAt! > new Date());
  assert.equal((await J.getJob(shop.id, job.jobId))!.purged, false, "never claims to be deleted when it is not");

  setStorage(real);
  assert.equal((await cleanup()).deleted, 0, "waits before trying again");
  await db.update(files).set({ retryAt: sql`now()` }).where(eq(files.id, job.fileId));
  await cleanup();
  assert.ok((await row()).deletedAt);
  assert.equal(onDisk(shop.id, job.jobId), 0);
});

test("a file removed while its last part is still arriving leaves nothing behind", async () => {
  const { shop } = await makeShop();
  const { token, ids } = await J.addFiles(shop.id, null, [meta(900)]);
  const real = storage();
  setStorage({
    ...real,
    put: async (key, bytes) => {
      await real.put(key, bytes);
      await J.dropFile(ids[0]!, token);
    },
  });
  await assert.rejects(J.putPart(ids[0]!, token, 0, pdf(900)), fails("draft_expired"));
  setStorage(real);
  const [draft] = await (await getDb()).select().from(jobs).where(eq(jobs.token, token));
  assert.equal(onDisk(shop.id, draft!.id), 0);
});

test("customers can delete their own files", async () => {
  const { shop } = await makeShop();
  const waiting = await sendJob(shop.id);
  await purgeJob((await J.customerDelete(waiting.token))!);
  assert.equal(onDisk(shop.id, waiting.jobId), 0);
  assert.equal((await J.customerJob(shop.id, waiting.token))!.status, "cancelled");
  assert.equal((await J.customerJob(shop.id, waiting.token))!.files[0]!.gone, true);

  const printing = await sendJob(shop.id);
  await J.moveJob(shop, printing.jobId, "received", "processing");
  await purgeJob((await J.customerDelete(printing.token))!);
  assert.equal(await J.openFile(shop.id, printing.fileId), null);
  assert.equal((await J.customerJob(shop.id, printing.token))!.status, "processing", "the paper is still theirs to collect");
  assert.equal(await J.customerDelete("no-such-token"), null);
});

test("two helpers cannot start the same job, and finishing can be undone", async () => {
  const { shop } = await makeShop();
  const job = await sendJob(shop.id);
  const both = await Promise.all([J.moveJob(shop, job.jobId, "received", "processing"), J.moveJob(shop, job.jobId, "received", "processing")]);
  assert.deepEqual(both.sort(), [false, true]);
  assert.equal(await J.moveJob(shop, job.jobId, "processing", "ready"), true);
  const bill = { amount: 2400, shopNote: "", paidBy: "upi" as const };
  assert.equal(await J.moveJob(shop, job.jobId, "received", "completed", bill), false, "the screen was out of date");
  assert.equal((await J.getJob(shop.id, job.jobId))!.paidBy, null, "so its payment is not recorded either");
  assert.equal(await J.moveJob(shop, job.jobId, "ready", "completed", bill), true);
  assert.equal((await J.getJob(shop.id, job.jobId))!.amount, 2400);
  assert.equal((await J.listQueue(shop.id)).length, 0);
  assert.ok(await J.openFile(shop.id, job.fileId), "one more copy is still possible");
  assert.equal(await J.moveJob(shop, job.jobId, "completed", "ready"), true);
  assert.equal((await J.getJob(shop.id, job.jobId))!.paidBy, null, "undo takes the payment back too");
});

test("an open list is only sent again when something on it has changed", async () => {
  const { shop } = await makeShop();
  const other = await makeShop();
  const db = await getDb();
  let last = await J.queueStamp(shop.id);
  /** Does what happened change the list's fingerprint? */
  const changed = async (open?: string) => {
    const now = await J.queueStamp(shop.id, open);
    const different = now !== last;
    last = now;
    return different;
  };
  assert.equal(await changed(), false);
  await sendJob(other.shop.id);
  assert.equal(await changed(), false, "another shop's work is not news");

  const job = await sendJob(shop.id);
  assert.equal(await changed(), true, "a new job");
  assert.equal(await changed(), false);
  await J.moveJob(shop, job.jobId, "received", "processing");
  assert.equal(await changed(), true, "a new status");
  await J.saveBill(shop, job.jobId, { amount: 500, shopNote: "" });
  assert.equal(await changed(), true, "a new price");
  await J.customerDelete(job.token);
  assert.equal(await changed(), true, "the customer deleted the file");

  const second = await sendJob(shop.id);
  assert.equal(await changed(), true);
  await db.update(jobs).set({ expiresAt: sql`now() + interval '300 milliseconds'` }).where(eq(jobs.id, second.jobId));
  assert.equal(await changed(), true);
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(await changed(), true, "a file ran out of time, although nothing was written");

  // A finished job left open on the screen is still watched, or a second helper would take the money twice.
  await J.moveJob(shop, job.jobId, "processing", "completed");
  assert.equal(await changed(job.jobId), true);
  await J.saveBill(shop, job.jobId, { amount: 500, shopNote: "", paidBy: "cash" });
  assert.equal(await changed(job.jobId), true, "paid on the other screen");
  const mine = await J.queueStamp(shop.id);
  const theirs = await sendJob(other.shop.id);
  assert.equal(await J.queueStamp(shop.id, theirs.jobId), mine, "another shop's job cannot be watched");
});

test("money is counted on the day it is handed over", async () => {
  const { shop } = await makeShop();
  const today = istDayRange(istDate())!;
  const yesterday = { from: new Date(today.from.getTime() - 86_400_000), to: today.from };
  const [cash, owed] = [await sendJob(shop.id), await sendJob(shop.id)];
  await J.saveBill(shop, cash.jobId, { amount: 1000, shopNote: "", paidBy: "cash" });
  await J.moveJob(shop, cash.jobId, "received", "completed");
  await J.saveBill(shop, owed.jobId, { amount: 2500, shopNote: "Raju, pays on Friday", paidBy: null });
  await J.moveJob(shop, owed.jobId, "received", "completed");
  assert.deepEqual(await J.totals(shop.id, today), { done: 2, cash: 1000, upi: 0, other: 0, due: 2500 });
  assert.deepEqual((await J.listHistory(shop.id, today, { paid: "due" })).map((j) => j.shopNote), ["Raju, pays on Friday"]);

  // Finished yesterday, paid today.
  await (await getDb()).update(jobs).set({ closedAt: sql`now() - interval '1 day'` }).where(eq(jobs.id, owed.jobId));
  assert.equal((await J.totals(shop.id, yesterday)).due, 2500);
  await J.saveBill(shop, owed.jobId, { amount: 2500, shopNote: "", paidBy: "upi" });
  assert.deepEqual(await J.totals(shop.id, today), { done: 1, cash: 1000, upi: 2500, other: 0, due: 0 });
  assert.equal((await J.totals(shop.id, yesterday)).due, 0);
  assert.equal((await J.listHistory(shop.id, today, {})).length, 2);
  assert.equal((await J.listHistory(shop.id, today, { q: cash.code })).length, 1);
});

test("a new logo always has a new address, because the old one is cached for a year", async () => {
  const { shop } = await makeShop();
  const version = async (bytes: Uint8Array | null) => {
    await S.saveLogo(shop.id, bytes && { type: "png", bytes });
    return (await S.findShop(shop.slug))!.logoVersion;
  };
  const versions = [await version(Uint8Array.of(1)), await version(Uint8Array.of(2))];
  assert.equal(await version(null), null);
  versions.push(await version(Uint8Array.of(3)));
  assert.equal(new Set(versions).size, 3, `${versions}`);
  assert.deepEqual([...(await S.getLogo(shop.slug))!.bytes], [3]);
});

test("services: hiding, ordering, requesting", async () => {
  const { shop } = await makeShop();
  await S.addServices(shop.id, [{ name: "One", govtFee: 10700, shopFee: 10000 }, { name: "Two" }, { name: "Three" }]);
  const names = async (active = false) => (await S.listServices(shop.id, active)).map((s) => s.name);
  const [one, two] = await S.listServices(shop.id);
  await S.moveService(shop.id, one!.id, 1);
  assert.deepEqual(await names(), ["Two", "One", "Three"]);
  await S.moveService(shop.id, two!.id, -1);
  assert.deepEqual(await names(), ["Two", "One", "Three"], "the first cannot move up");
  await S.updateService(shop.id, two!.id, { active: false });
  assert.deepEqual(await names(true), ["One", "Three"]);
  await assert.rejects(J.requestService(shop.id, two!.id, { name: "", phone: "", note: "" }), fails("not_found"));

  const { code, token } = await J.requestService(shop.id, one!.id, { name: "Asha", phone: "", note: "" });
  const [job] = await J.listQueue(shop.id);
  assert.equal(job!.code, code);
  assert.equal(job!.estimate, 20700);
  await S.deleteService(shop.id, one!.id);
  assert.equal((await J.customerJob(shop.id, token))!.serviceName, "One", "the request outlives the listing");
  assert.equal((await J.searchJobs(shop.id, "asha")).length, 1);
});

test("a service request nobody answers forgets who asked", async () => {
  const { shop } = await makeShop();
  await S.addServices(shop.id, [{ name: "PAN card" }]);
  const [service] = await S.listServices(shop.id);
  const ask = async () => {
    const { token } = await J.requestService(shop.id, service!.id, { name: "Asha", phone: "+919876543210", note: "Call after 5" });
    return (await (await getDb()).select().from(jobs).where(eq(jobs.token, token)))[0]!.id;
  };
  const [ignored, answered] = [await ask(), await ask()];
  await J.moveJob(shop, answered, "received", "completed");
  await expire(ignored);
  await expire(answered);
  await cleanup();
  const gone = (await J.getJob(shop.id, ignored))!;
  assert.deepEqual([gone.status, gone.customerName, gone.customerPhone, gone.note], ["expired", "", "", ""]);
  assert.equal((await J.getJob(shop.id, answered))!.customerName, "Asha", "finished work stays in the shop's books for 30 days");
});

test("a paused shop and a full shop both say so", async () => {
  const { shop } = await makeShop();
  const draft = await J.addFiles(shop.id, null, [meta(900)]);
  await upload(draft.ids[0]!, draft.token, pdf(900));
  await S.updateShop(shop.id, { paused: true });
  await assert.rejects(J.addFiles(shop.id, null, [meta(10)]), fails("paused"));
  await assert.rejects(J.submitPrint(shop.id, draft.token, { files: [choice(draft.ids[0]!)], note: "" }), fails("paused"));
  await S.updateShop(shop.id, { paused: false, colorOn: false });
  await assert.rejects(J.submitPrint(shop.id, draft.token, { files: [{ ...choice(draft.ids[0]!), color: true }], note: "" }), fails("color_off"));

  process.env.SHOP_STORAGE_MB = "1";
  await assert.rejects(J.addFiles(shop.id, null, [meta(PART_BYTES)]), fails("storage_full"));
  delete process.env.SHOP_STORAGE_MB;
  await J.addFiles(shop.id, null, [meta(PART_BYTES)]);
});

test("files sent while the shop is closed wait for it to open", async () => {
  const none = null;
  const now = new Date();
  const weekday = (new Date(now.getTime() + 330 * 60_000).getUTCDay() + 6) % 7;
  const hours = Array.from({ length: 7 }, (_, d) => (d === (weekday + 2) % 7 ? { open: "09:00", close: "21:00" } : none));
  const { shop } = await makeShop({ hours, keepWaitingHours: 12 });
  const job = await sendJob(shop.id);
  const keeps = new Date((await J.getJob(shop.id, job.jobId))!.expiresAt).getTime() - now.getTime();
  assert.ok(keeps > 36 * 3_600_000, "12 hours from opening day after tomorrow, not from now");
});

test("rate limits count per caller and reset", async () => {
  const key = `t:${unique()}`;
  assert.deepEqual([await allow(key, 2, 60), await allow(key, 2, 60), await allow(key, 2, 60)], [true, true, false]);
  const brief = `t:${unique()}`;
  assert.deepEqual([await allow(brief, 1, 0), await allow(brief, 1, 0)], [true, true], "a finished window starts again");
  const from = (ip: string) => caller(new Headers({ "x-real-ip": ip }));
  assert.equal(from("2409:40e0:1:2:aaaa::1"), from("2409:40e0:1:2:bbbb::9"), "one phone, one caller");
  assert.notEqual(from("2409:40e0:1:2::1"), from("2409:40e0:1:3::1"));
  assert.notEqual(from("203.0.113.1"), from("203.0.113.2"));
  assert.ok(!from("203.0.113.1").includes("203"), "addresses are never stored");
});

test("a shop with jobs cannot be deleted from under its files", async () => {
  const { shop } = await makeShop();
  await sendJob(shop.id);
  await assert.rejects((await getDb()).delete(shops).where(eq(shops.id, shop.id)));
});

test("a new job wakes the shop's phones, and only the browser makers' services are ever called", async () => {
  const { createPublicKey, verify } = await import("node:crypto");
  const P = await import("../src/lib/push.ts");
  const own = "https://fcm.googleapis.com/fcm/send/own";
  assert.ok([own, "https://web.push.apple.com/Q1", "https://updates.push.services.mozilla.com/wpush/v2/a", "https://wns2-pn1p.notify.windows.com/w/?token=a"].every(P.isPushAddress));
  for (const bad of ["http://fcm.googleapis.com/a", "https://example.test/a", "https://fcm.googleapis.com.example.test/a", "https://evilgoogleapis.com/a", "https://fcm.googleapis.com:8443/a", "https://me@fcm.googleapis.com/a", "https://127.0.0.1/a", "file:///etc/passwd", ""])
    assert.equal(P.isPushAddress(bad), false, bad);

  // The ticket must hold for the push service named in it, and be signed with the key the browser was given.
  const [, head, body, signature, key] = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(P.pushTicket(own))!;
  assert.equal(key, P.pushKey());
  const point = Buffer.from(key!, "base64url");
  const open = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") } });
  assert.ok(verify("sha256", Buffer.from(`${head}.${body}`), { key: open, dsaEncoding: "ieee-p1363" }, Buffer.from(signature!, "base64url")));
  const claims = JSON.parse(Buffer.from(body!, "base64url").toString());
  assert.equal(claims.aud, "https://fcm.googleapis.com");
  assert.ok(claims.exp > Date.now() / 1000 && claims.exp < Date.now() / 1000 + 24 * 3600);

  const { shop, userId, email } = await makeShop();
  const login = async () => (await auth.readSession(await auth.createSession(userId, "Chrome on Android")))!;
  const [phone, tablet] = [await login(), await login()];
  assert.equal(phone.email, email);
  const calls: { to: string; headers: Record<string, string>; body: unknown }[] = [];
  let answer = 201;
  const real = globalThis.fetch;
  globalThis.fetch = (async (to: string, init: { headers: Record<string, string>; body?: unknown }) => {
    calls.push({ to, headers: init.headers, body: init.body });
    return new Response(null, { status: answer });
  }) as typeof fetch;
  try {
    await P.savePushAddress(phone.id, own);
    assert.equal(calls.length, 1, "the first message proves that it works");
    assert.equal((await P.news(phone)).title, "Messages are on");
    await P.savePushAddress(tablet.id, "https://web.push.apple.com/tablet");
    calls.length = 0;

    await S.addServices(shop.id, [{ name: "PAN card, new" }]);
    const [service] = await S.listServices(shop.id);
    const { code } = await J.requestService(shop.id, service!.id, { name: "Somebody", phone: "", note: "" });
    await P.tellShop(shop.id);
    assert.deepEqual(calls.map((c) => c.to).sort(), [own, "https://web.push.apple.com/tablet"]);
    assert.ok(calls.every((c) => c.body === undefined && c.headers.ttl && c.headers.urgency === "high"), "messages are sent empty");
    const said = await P.news(phone);
    assert.deepEqual(said, { title: `New job ${code}`, body: "PAN card, new" });
    assert.ok(!JSON.stringify(said).includes("Somebody"), "no names on a locked screen");

    await P.tellShop((await makeShop()).shop.id);
    assert.equal(calls.length, 2, "another shop's phones stay silent");

    // Logged out, or switched off in the browser: never called again.
    await auth.endOtherSessions(userId, phone.id);
    answer = 410;
    await P.tellShop(shop.id);
    assert.equal(calls.at(-1)!.to, own);
    assert.equal(calls.length, 3);
    assert.equal(await P.pushAddress(phone.id), null);
    await P.tellShop(shop.id);
    assert.equal(calls.length, 3);

    // The same phone in the hands of the next login belongs to that one alone.
    answer = 201;
    const next = await login();
    await P.savePushAddress(phone.id, own);
    await P.savePushAddress(next.id, own);
    assert.equal(await P.pushAddress(phone.id), null);
    assert.equal(await P.pushAddress(next.id), own);
  } finally {
    globalThis.fetch = real;
  }
});
