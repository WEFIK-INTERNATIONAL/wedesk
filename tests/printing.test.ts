// The way from a press on Print to the shop's own computer, on an in-memory Postgres.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { eq, sql } from "drizzle-orm";

const DATA = mkdtempSync(path.join(tmpdir(), "wedesk-print-"));
process.env.DATA_DIR = DATA;
process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
delete process.env.S3_ENDPOINT;
delete process.env.SUPABASE_PUBLISHABLE_KEY;

const { computers, files, getDb, jobs, shops } = await import("../src/lib/db/index.ts");
const auth = await import("../src/lib/auth.ts");
const J = await import("../src/lib/jobs.ts");
const S = await import("../src/lib/shops.ts");
const C = await import("../src/lib/computers.ts");
const P = await import("../src/lib/printing.ts");
const W = await import("../src/lib/wake.ts");
const { cleanup } = await import("../src/lib/cleanup.ts");
const { APP, obstacle } = await import("../src/lib/printer.ts");
type Ask = Parameters<typeof P.work>[2];

after(() => {
  rmSync(DATA, { recursive: true, force: true });
  setImmediate(() => process.exit());
});

const LASER = { name: "\\\\FRONT\\Laser (Copy 1)", color: false, duplex: true };
const INKJET = { name: "रंगीन प्रिंटर", color: true, duplex: false };
const FAX = { name: "Laser FAX", color: false, duplex: false };

let n = 0;
async function makeShop(patch: Parameters<typeof S.updateShop>[1] = {}) {
  const slug = `print-${Date.now().toString(36)}-${n++}`;
  const made = await auth.register({ email: `${slug}@example.test`, password: "correct horse", shopName: "Test", slug });
  assert.ok("userId" in made);
  const shop = (await S.findShop(slug))!;
  await S.updateShop(shop.id, { hours: Array(7).fill({ open: "00:00", close: "23:59" }), ...patch });
  return (await S.findShop(slug))!;
}
type Sent = { color?: boolean; duplex?: boolean; copies?: number; range?: string; pages?: number | null; locked?: boolean };
async function send(shopId: string, list: Sent[] = [{}], note = "") {
  const bytes = new Uint8Array(2000).fill(97);
  bytes.set(Buffer.from("%PDF-1.4\n"));
  const draft = await J.addFiles(shopId, null, list.map((f, i) => ({ name: `Secret name ${i}.pdf`, type: "pdf", size: bytes.length, pages: f.pages === undefined ? 2 : f.pages, locked: f.locked ?? false })));
  for (const id of draft.ids) await J.putPart(id, draft.token, 0, bytes);
  const { code } = await J.submitPrint(shopId, draft.token, { note, files: list.map((f, i) => ({ id: draft.ids[i]!, color: f.color ?? false, duplex: f.duplex ?? false, copies: f.copies ?? 1, range: f.range ?? null })) });
  const [job] = await (await getDb()).select().from(jobs).where(eq(jobs.token, draft.token));
  return { id: job!.id, code, token: draft.token, files: draft.ids };
}

/** A computer that the shop has accepted, and a way to speak for its program. */
async function connect(shopId: string, printers = [LASER, INKJET]) {
  const { key, code } = await C.introduce({ name: "FRONT-DESK", version: "1.0.0", printers });
  assert.ok(await C.acceptComputer(shopId, code));
  const ask = async (more: Partial<Ask> = {}) => {
    const who = (await C.readComputer(key))!;
    return P.work(who.computer, who.shop, { version: "1.0.0", listening: false, ready: true, reports: [], ...more });
  };
  return { key, ask, done: (file: string) => ask({ ready: false, reports: [{ file, state: "done", note: null }] }) };
}
const look = async (shopId: string, jobId: string) => (await J.getJob(shopId, jobId))!;
const states = async (shopId: string, jobId: string) => (await look(shopId, jobId)).files.map((f) => (f.print ? [f.print.state, f.print.note].filter(Boolean).join(" ") : "never"));
const ago = async (table: typeof files | typeof jobs | typeof computers, column: string, id: string, minutes: number) =>
  (await getDb()).execute(sql`update ${table} set ${sql.identifier(column)} = ${sql.identifier(column)} - make_interval(mins => ${minutes}) where id = ${id}`);

test("a computer can do nothing until the owner accepts it, and the code works once", async () => {
  const shop = await makeShop();
  const { key, code } = await C.introduce({ name: "FRONT-DESK", version: "1.0.0", printers: [FAX, INKJET, LASER] });
  assert.match(code, /^[A-HJKMNP-Z2-9]{8}$/);
  const stranger = (await C.readComputer(key))!;
  assert.equal(stranger.shop, null);
  const answer = await P.work(stranger.computer, stranger.shop, { version: "1.0.0", listening: false, ready: true, reports: [] });
  assert.deepEqual([answer.shop, answer.work, answer.listen], [null, null, null]);

  assert.deepEqual(await C.findRequest(code), { name: "FRONT-DESK", system: "windows", code, printers: [FAX, INKJET, LASER] });
  assert.equal(await C.acceptComputer(shop.id, "AAAAAAAA"), false);
  assert.equal(await C.acceptComputer(shop.id, code), true);
  assert.equal(await C.findRequest(code), null);
  assert.equal(await C.acceptComputer((await makeShop()).id, code), false, "a code that was used belongs to nobody else");
  const mine = (await C.getComputer(shop.id))!;
  assert.equal(mine.bw, LASER.name, "the black and white printer comes first, and a fax never does");
  assert.equal(mine.color, INKJET.name);
  assert.equal((await C.readComputer(key))!.shop!.id, shop.id);
  assert.equal(await C.readComputer("made-up"), null);
  assert.equal(await C.readComputer(mine.key), null, "the stored hash is not a usable key");
});

test("a request nobody accepts expires, can be refused, and is cleaned away", async () => {
  const shop = await makeShop();
  const old = await C.introduce({ name: "A", version: "1.0.0", printers: [LASER] });
  await (await getDb()).update(computers).set({ createdAt: sql`now() - interval '16 minutes'` }).where(eq(computers.code, old.code));
  assert.equal(await C.findRequest(old.code), null);
  assert.equal(await C.acceptComputer(shop.id, old.code), false);
  assert.equal(await C.readComputer(old.key), null, "its program is told to start again");
  const no = await C.introduce({ name: "B", version: "1.0.0", printers: [LASER] });
  await C.refuseComputer(no.code);
  assert.equal(await C.readComputer(no.key), null);
  await (await getDb()).update(computers).set({ createdAt: sql`now() - interval '2 hours'` }).where(eq(computers.code, old.code));
  const kept = await connect(shop.id);
  await (await getDb()).update(computers).set({ createdAt: sql`now() - interval '2 hours'` }).where(eq(computers.shopId, shop.id));
  await cleanup();
  assert.equal((await (await getDb()).select().from(computers).where(eq(computers.code, old.code))).length, 0);
  assert.ok(await C.readComputer(kept.key), "an accepted computer stays");
});

test("a second computer takes the place of the first and keeps the owner's choices", async () => {
  const shop = await makeShop();
  const first = await connect(shop.id);
  await C.saveComputer(shop.id, { bw: INKJET.name, auto: true, slip: true });
  const job = await send(shop.id);
  await P.printJob(shop, job.id);
  await first.ask();
  await connect(shop.id, [LASER, INKJET]);
  assert.equal(await C.readComputer(first.key), null, "the old key is dead");
  const now = (await C.getComputer(shop.id))!;
  assert.deepEqual([now.bw, now.auto, now.slip], [INKJET.name, true, true]);
  assert.deepEqual(await states(shop.id, job.id), ["failed restarted"], "nobody will report on it any more");
  await C.removeComputer(shop.id);
  assert.equal(await C.getComputer(shop.id), null);
  assert.equal(await P.printJob(shop, job.id), false);
});

test("one press prints the whole job in order, on the right printers, with the customer's choices", async () => {
  const shop = await makeShop();
  const pc = await connect(shop.id);
  await C.saveComputer(shop.id, { slip: true });
  const first = await send(shop.id, [{ copies: 3, duplex: true, range: "1 to 2" }, { color: true }]);
  const second = await send(shop.id);
  assert.equal((await pc.ask()).work, null, "nothing prints without a press");

  assert.equal(await P.printJob(shop, second.id), true);
  assert.equal(await P.printJob(shop, first.id), true);
  assert.equal((await look(shop.id, first.id)).status, "processing");
  const a = (await pc.ask()).work!;
  assert.equal(a.file, second.files[0], "in the order of the presses, not of the queue");
  assert.equal(a.title, `WeDesk ${second.code}`);
  const b = (await pc.ask()).work!;
  assert.deepEqual({ ...b, slip: b.slip?.code }, { file: first.files[0], type: "pdf", printer: LASER.name, color: false, duplex: true, copies: 3, range: "1-2", pages: 2, title: `WeDesk ${first.code}, 1 of 2`, slip: first.code });
  assert.match(b.slip!.text, /^2 files, \d{1,2}:\d\d [ap]m$/);
  const c = (await pc.ask()).work!;
  assert.deepEqual([c.printer, c.color, c.slip], [INKJET.name, true, null], "one slip for each job");
  assert.equal((await pc.ask()).work, null, "each file is handed out once");
  assert.ok(!JSON.stringify([a, b, c]).includes("Secret"), "no file names in the Windows print queue");

  await pc.done(b.file);
  assert.equal((await look(shop.id, first.id)).status, "processing", "half a job is not ready");
  await pc.done(c.file);
  await pc.done(c.file); // the answer got lost and the program says it again
  assert.equal((await look(shop.id, first.id)).status, "ready");
  assert.deepEqual((await look(shop.id, first.id)).events.map((e) => e.type), ["received", "processing", "ready"]);
});

test("pressing twice prints once, pressing again prints what is missing, then everything", async () => {
  const shop = await makeShop();
  const pc = await connect(shop.id);
  const job = await send(shop.id, [{}, {}]);
  assert.deepEqual((await Promise.all([P.printJob(shop, job.id), P.printJob(shop, job.id)])).sort(), [false, true]);
  const [a, b] = [(await pc.ask()).work!, (await pc.ask()).work!];
  assert.equal((await pc.ask()).work, null);
  await pc.done(a.file);
  await pc.ask({ ready: false, reports: [{ file: b.file, state: "failed", note: "jam" }] });
  assert.deepEqual(await states(shop.id, job.id), ["done", "failed jam"]);
  assert.equal((await look(shop.id, job.id)).status, "processing");

  assert.equal(await P.printJob(shop, job.id), true);
  assert.equal((await pc.ask()).work!.file, b.file, "only the one that failed");
  assert.equal((await pc.ask()).work, null);
  await pc.done(b.file);
  assert.equal((await look(shop.id, job.id)).status, "ready");

  assert.equal(await P.printJob(shop, job.id), true, "somebody spilled tea on it");
  assert.equal((await look(shop.id, job.id)).status, "ready", "a second print does not send the customer back into the queue");
  assert.ok((await pc.ask()).work && (await pc.ask()).work);
  assert.equal(await P.printJob(shop, job.id, job.files[1]), false, "still printing");
  await pc.done(a.file);
  assert.equal(await P.printJob(shop, job.id, job.files[0]), true);
  assert.equal((await pc.ask()).work!.file, a.file, "a single file");
});

test("what a printer cannot do is never sent to it", async () => {
  const view = { bw: LASER, color: null };
  const file = { locked: false, color: false, duplex: false };
  assert.equal(obstacle(file, view), null);
  assert.equal(obstacle({ ...file, duplex: true }, view), null);
  assert.equal(obstacle({ ...file, duplex: true }, { ...view, bw: FAX }), "one_side");
  assert.equal(obstacle({ ...file, color: true }, view), "no_color");
  assert.equal(obstacle(file, { bw: null, color: INKJET }), "no_bw");
  assert.equal(obstacle({ ...file, locked: true }, view), "locked");

  const shop = await makeShop();
  const pc = await connect(shop.id);
  const job = await send(shop.id, [{ locked: true }, {}, { color: true, duplex: true }]);
  assert.equal(await P.printJob(shop, job.id, job.files[0]), false);
  assert.equal((await look(shop.id, job.id)).status, "received", "nothing was sent, so nothing has started");
  assert.equal(await P.printJob(shop, job.id), true);
  assert.deepEqual(await states(shop.id, job.id), ["never", "waiting", "never"]);
  const only = (await pc.ask()).work!;
  await pc.done(only.file);
  assert.equal((await look(shop.id, job.id)).status, "processing", "two files still need somebody's hands");

  // The printer was removed from Windows between the press and the paper.
  const next = await send(shop.id);
  await P.printJob(shop, next.id);
  assert.equal((await pc.ask({ printers: [INKJET] })).work, null);
  assert.deepEqual(await states(shop.id, next.id), ["failed no_printer"]);
  const now = (await C.getComputer(shop.id))!;
  assert.deepEqual([C.printerView(now, shop.hours)!.bw, now.bw], [null, LASER.name], "the choice is remembered for when it is plugged in again");
});

test("trouble at the printer is shown and passes, and can be given up", async () => {
  const shop = await makeShop();
  const pc = await connect(shop.id);
  const job = await send(shop.id);
  await P.printJob(shop, job.id);
  const { file } = (await pc.ask()).work!;
  const say = (state: "printing" | "failed", note: "paper" | "offline" | null) => pc.ask({ ready: false, reports: [{ file, state, note }] });
  await say("printing", "paper");
  assert.deepEqual(await states(shop.id, job.id), ["printing paper"]);
  await say("printing", null);
  assert.deepEqual(await states(shop.id, job.id), ["printing"]);
  await say("failed", "offline");
  assert.deepEqual(await states(shop.id, job.id), ["failed offline"]);
  await say("printing", null);
  assert.deepEqual(await states(shop.id, job.id), ["failed offline"], "what is over stays over");
});

test("a job can be stopped before and while it prints", async () => {
  const shop = await makeShop();
  const pc = await connect(shop.id);
  const early = await send(shop.id);
  await P.printJob(shop, early.id);
  await P.stopJob(shop, early.id);
  assert.equal((await pc.ask()).work, null);
  assert.deepEqual(await states(shop.id, early.id), ["failed stopped"]);
  assert.equal((await look(shop.id, early.id)).status, "received", "nothing came out, so the customer is back in the queue");

  const late = await send(shop.id, [{}, {}]);
  await P.printJob(shop, late.id);
  const { file } = (await pc.ask()).work!;
  await P.stopJob(shop, late.id);
  assert.deepEqual(await states(shop.id, late.id), ["stopping", "failed stopped"]);
  const answer = await pc.ask({ reports: [{ file, state: "printing", note: null }] });
  assert.deepEqual([answer.stop, answer.work], [[file], null]);
  await pc.ask({ reports: [{ file, state: "failed", note: "stopped" }] });
  assert.deepEqual(await states(shop.id, late.id), ["failed stopped", "failed stopped"]);
  assert.equal((await look(shop.id, late.id)).status, "processing", "some pages may be out");
  assert.deepEqual((await pc.ask()).stop, []);
});

test("a computer that starts again or was away never surprises anybody", async () => {
  const shop = await makeShop();
  const pc = await connect(shop.id);
  const job = await send(shop.id, [{}, {}]);
  await P.printJob(shop, job.id);
  await pc.ask();
  assert.ok((await pc.ask({ fresh: true })).work, "what was only waiting is printed now");
  assert.deepEqual(await states(shop.id, job.id), ["failed restarted", "printing"], "what was on its way is not repeated by itself");

  const away = await send(shop.id);
  await P.printJob(shop, away.id);
  const mine = (await C.getComputer(shop.id))!;
  await ago(files, "print_at", away.files[0]!, 11);
  await ago(computers, "seen_at", mine.id, 12);
  assert.equal(C.printerView((await C.getComputer(shop.id))!, shop.hours)!.online, false);
  assert.equal((await pc.ask()).work, null);
  assert.deepEqual(await states(shop.id, away.id), ["failed late"]);
  assert.equal(C.printerView((await C.getComputer(shop.id))!, shop.hours)!.online, true);

  // A long line at a computer that was there all the time is not late.
  const long = await send(shop.id);
  await P.printJob(shop, long.id);
  await ago(files, "print_at", long.files[0]!, 11);
  assert.equal((await pc.ask()).work!.file, long.files[0]);
});

test("work that got lost on its way to the computer is given again, and nothing else is", async () => {
  const shop = await makeShop();
  const { ask } = await connect(shop.id);
  const job = await send(shop.id, [{}, {}]);
  await P.printJob(shop, job.id);
  assert.equal((await ask()).work?.file, job.files[0], "the internet fails before this answer arrives");
  assert.equal((await ask({ holding: [] })).work?.file, job.files[0]);
  assert.equal((await ask({ holding: [job.files[0]!] })).work?.file, job.files[1], "what it holds is not given twice");
  assert.equal((await ask({ holding: job.files })).work, null);
  assert.deepEqual(await states(shop.id, job.id), ["printing", "printing"]);

  // Its report arrived and the answer to it did not: the same report comes again, and the file is over all the same.
  const reports = [{ file: job.files[0]!, state: "done" as const, note: null }];
  for (let i = 0; i < 2; i++) assert.equal((await ask({ holding: [job.files[1]!], reports })).work, null);
  await P.stopJob(shop, job.id);
  assert.deepEqual((await ask({ holding: [job.files[1]!] })).stop, [job.files[1]]);
  assert.deepEqual((await ask({ holding: [] })).stop, [], "it never had it, so there is nothing to stop");
  assert.deepEqual(await states(shop.id, job.id), ["done", "failed stopped"]);

  await P.printTest(shop.id, "bw");
  assert.equal((await ask({ holding: [] })).work?.type, "test");
  assert.equal((await ask({ holding: [] })).work?.type, "test");
  assert.equal((await ask({ holding: ["test"] })).work, null);
});

test("nothing is printed after the customer deleted it, the shop cancelled it, or it expired", async () => {
  const shop = await makeShop();
  const pc = await connect(shop.id);
  const [gone, off, old] = [await send(shop.id), await send(shop.id), await send(shop.id)];
  for (const j of [gone, off, old]) await P.printJob(shop, j.id);
  await J.customerDelete(gone.token);
  await J.moveJob(shop, off.id, "processing", "cancelled");
  await (await getDb()).update(jobs).set({ expiresAt: sql`now() - interval '1 minute'` }).where(eq(jobs.id, old.id));
  assert.equal((await pc.ask()).work, null);
  assert.equal(await P.printJob(shop, gone.id), false);
  assert.equal(await P.printJob(shop, off.id), false);
  assert.equal(await P.printJob(shop, old.id), false);
});

test("the page count comes from a stranger's phone, so the true one is shown before paper is used", async () => {
  const shop = await makeShop();
  const pc = await connect(shop.id);
  const job = await send(shop.id, [{ pages: 1 }]);
  await P.printJob(shop, job.id);
  const { file, pages } = (await pc.ask()).work!;
  assert.equal(pages, 1);
  await pc.ask({ ready: false, reports: [{ file, state: "failed", note: "pages", pages: 500 }] });
  assert.equal((await look(shop.id, job.id)).files[0]!.pages, 500);
  assert.deepEqual(await states(shop.id, job.id), ["failed pages"]);
  await P.printJob(shop, job.id);
  assert.equal((await pc.ask()).work!.pages, 500, "now the shop knows, and pressed again");
});

test("one shop's computer never touches another shop", async () => {
  const [mine, theirs] = [await makeShop(), await makeShop()];
  const [pc, spy] = [await connect(mine.id), await connect(theirs.id)];
  const job = await send(mine.id);
  assert.equal(await P.printJob(theirs, job.id), false);
  await P.printJob(mine, job.id);
  assert.equal((await spy.ask()).work, null);
  assert.equal(await P.openPrinting(mine.id, job.files[0]!), null, "bytes only while it prints");
  const { file } = (await pc.ask()).work!;
  assert.ok(await P.openPrinting(mine.id, file));
  assert.equal(await P.openPrinting(theirs.id, file), null);
  await spy.ask({ reports: [{ file, state: "done", note: null }] });
  await P.stopJob(theirs, job.id);
  assert.deepEqual(await states(mine.id, job.id), ["printing"]);
});

test("printing without a click happens only when every condition holds", async () => {
  const shop = await makeShop();
  const pc = await connect(shop.id);
  const goes = async (list?: Sent[], note?: string) => {
    const job = await send(shop.id, list, note);
    await P.printByItself(shop.id, job.token);
    const went = (await look(shop.id, job.id)).status === "processing";
    await J.moveJob(shop, job.id, went ? "processing" : "received", "cancelled");
    return went;
  };
  assert.equal(await goes(), false, "off at first");
  await C.saveComputer(shop.id, { auto: true });
  assert.equal(await goes(), true);
  assert.equal(await goes([{ pages: 10, copies: 2 }]), true, "exactly 20 pages");
  assert.equal(await goes([{ pages: 7, copies: 3 }]), false, "21 pages");
  assert.equal(await goes([{ pages: 100, range: "1-20" }]), true, "only the pages that were asked for count");
  assert.equal(await goes([{ pages: null }]), false);
  assert.equal(await goes([{ locked: true }]), false);
  assert.equal(await goes([{}, { color: true, duplex: true }]), false, "half a job is not printed by itself");
  assert.equal(await goes([{}], "spiral binding"), false);

  const mine = (await C.getComputer(shop.id))!;
  await ago(computers, "seen_at", mine.id, 30);
  assert.equal(await goes(), false, "the computer is off");
  await pc.ask({ ready: false });
  assert.equal(await goes(), true);
  await S.updateShop(shop.id, { hours: Array(7).fill(null) });
  assert.equal(await goes(), false, "nobody is there");
  await S.updateShop(shop.id, { hours: Array(7).fill({ open: "00:00", close: "23:59" }) });
  for (let i = 0; i < 15; i++) await J.moveJob(shop, (await send(shop.id)).id, "received", "ready");
  assert.equal(await goes(), false, "15 printed jobs are waiting for somebody");
});

test("a finished job whose paper never came is not forgotten", async () => {
  const shop = await makeShop();
  const pc = await connect(shop.id);
  const [paid, fine, wrong] = [await send(shop.id, [{}, {}]), await send(shop.id), await send(shop.id)];
  for (const j of [paid, fine, wrong]) {
    await P.printJob(shop, j.id);
    await J.moveJob(shop, j.id, "processing", "completed", { amount: 400, shopNote: "", paidBy: "cash" }); // paid while it was still printing
  }
  assert.deepEqual(await P.unprinted(shop.id), [], "still on its way");
  const [a, b, c, d] = [(await pc.ask()).work!, (await pc.ask()).work!, (await pc.ask()).work!, (await pc.ask()).work!];
  await pc.ask({ ready: false, reports: [{ file: a.file, state: "printing", note: "paper" }] });
  assert.deepEqual(await P.unprinted(shop.id), [{ id: paid.id, code: paid.code, note: "paper" }], "out of paper right now");
  await pc.ask({ ready: false, reports: [{ file: a.file, state: "done", note: null }, { file: b.file, state: "failed", note: "jam" }, { file: c.file, state: "done", note: null }, { file: d.file, state: "failed", note: "broken" }] });
  await P.stopJob(shop, wrong.id);
  assert.deepEqual((await P.unprinted(shop.id)).map((j) => [j.code, j.note]).sort(), [[paid.code, "jam"], [wrong.code, "broken"]].sort());
  assert.equal((await look(shop.id, paid.id)).paidBy, "cash", "the money stays counted");

  await P.printJob(shop, paid.id);
  await pc.done((await pc.ask()).work!.file);
  assert.deepEqual((await P.unprinted(shop.id)).map((j) => j.code), [wrong.code]);
  await (await getDb()).update(files).set({ printAt: sql`now() - interval '3 hours'` }).where(eq(files.id, wrong.files[0]!));
  assert.deepEqual(await P.unprinted(shop.id), [], "by now everybody knows");
  assert.deepEqual(await P.unprinted((await makeShop()).id), []);
});

test("a phone can take the place of the computer", async () => {
  const shop = await makeShop();
  const { key, code } = await C.introduce({ name: "Shop phone", system: "android", version: "1.0.0", printers: [INKJET] });
  assert.ok(await C.acceptComputer(shop.id, code));
  const mine = (await C.getComputer(shop.id))!;
  assert.equal(C.printerView(mine, shop.hours).system, "android");
  const job = await send(shop.id, [{}, { color: true }]);
  await P.printJob(shop, job.id);
  const who = (await C.readComputer(key))!;
  const answer = await P.work(who.computer, who.shop, { version: "1.0.0", listening: true, ready: true, reports: [] });
  assert.equal(answer.work!.printer, INKJET.name, "one printer does both");
  assert.equal(answer.version, APP.version);
});

test("a test page goes through the same line", async () => {
  const shop = await makeShop();
  const pc = await connect(shop.id);
  await P.printTest(shop.id, "color");
  const { work } = await pc.ask();
  assert.deepEqual([work!.file, work!.type, work!.printer, work!.color], ["test", "test", INKJET.name, true]);
  assert.equal((await C.getComputer(shop.id))!.test!.state, "printing");
  assert.equal((await pc.ask()).work, null);
  await pc.ask({ reports: [{ file: "test", state: "failed", note: "offline" }] });
  assert.deepEqual({ ...(await C.getComputer(shop.id))!.test!, at: "" }, { which: "color", state: "failed", note: "offline", at: "" });
});

test("a closed shop lets the program rest, unless somebody is still at work", async () => {
  const shop = await makeShop({ hours: Array(7).fill(null) });
  const pc = await connect(shop.id);
  assert.equal((await pc.ask()).next, 300);
  const mine = (await C.getComputer(shop.id))!;
  await ago(computers, "seen_at", mine.id, 19);
  assert.equal(C.printerView((await C.getComputer(shop.id))!, shop.hours).online, true, "a phone that sleeps wakes up every 10 to 18 minutes");
  await ago(computers, "seen_at", mine.id, 2);
  assert.equal(C.printerView((await C.getComputer(shop.id))!, shop.hours).online, false);

  const job = await send(shop.id);
  assert.equal((await pc.ask()).next, 300, "a customer who sends something at night wakes nobody");
  await P.printJob(shop, job.id);
  await pc.done((await pc.ask()).work!.file);
  assert.ok((await pc.ask()).next <= 20, "somebody has just printed");
  await ago(jobs, "changed_at", job.id, 61);
  assert.equal((await pc.ask()).next, 300);
});

test("the computer is woken over Supabase, with the public key and nothing else", async () => {
  const shop = await makeShop();
  const pc = await connect(shop.id);
  const mine = (await C.getComputer(shop.id))!;
  assert.equal((await pc.ask()).listen, null, "not set up: it asks more often instead");
  assert.ok((await pc.ask()).next <= 20);
  await send(shop.id);
  assert.ok((await pc.ask()).next <= 5, "somebody is waiting");

  process.env.S3_ENDPOINT = "https://abcdefghijklmnop.storage.supabase.co/storage/v1/s3";
  const role = (r: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: r })).toString("base64url")}.x`;
  const calls: { url: string; init: { headers: Record<string, string>; body: string } }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: never) => (calls.push({ url, init }), new Response(null, { status: 202 }))) as typeof fetch;
  try {
    for (const secret of ["sb_secret_abcdef", role("service_role"), "nonsense"]) {
      process.env.SUPABASE_PUBLISHABLE_KEY = secret;
      assert.equal((await pc.ask()).listen, null, "a secret key never leaves the server");
      assert.match((await W.wakeProblem())!, /publishable/);
      await W.wakeShop(shop.id);
    }
    assert.equal(calls.length, 0);
    for (const open of ["sb_publishable_abc-DEF_1", role("anon")]) {
      process.env.SUPABASE_PUBLISHABLE_KEY = open;
      calls.length = 0;
      const { listen, next } = await pc.ask({ listening: true });
      assert.equal(next, 60);
      const at = new URL(listen!.url);
      assert.deepEqual([at.protocol, at.host, at.pathname, at.searchParams.get("apikey")], ["wss:", "abcdefghijklmnop.supabase.co", "/realtime/v1/websocket", open]);
      assert.match(listen!.topic, /^realtime:printer-[\w-]{43}$/);
      assert.ok(!listen!.topic.includes(mine.id));
      await W.wakeShop(shop.id);
      assert.equal(calls[0]!.url, "https://abcdefghijklmnop.supabase.co/realtime/v1/api/broadcast");
      assert.equal(calls[0]!.init.headers.apikey, open);
      assert.deepEqual(JSON.parse(calls[0]!.init.body), { messages: [{ topic: listen!.topic.slice(9), event: "look", payload: {} }] });
      assert.equal(await W.wakeProblem(), null);
    }
    calls.length = 0;
    await W.wakeShop((await makeShop()).id);
    assert.equal(calls.length, 0, "no computer, no call");
    globalThis.fetch = (async () => new Response(null, { status: 401 })) as typeof fetch;
    assert.match((await W.wakeProblem())!, /not accepted/);
    globalThis.fetch = (async () => Promise.reject(new Error("offline"))) as typeof fetch;
    await W.wakeShop(shop.id); // never throws
    assert.equal(await W.wakeProblem(), null, "a short outage there is not a problem of ours");
  } finally {
    globalThis.fetch = real;
    delete process.env.S3_ENDPOINT;
    delete process.env.SUPABASE_PUBLISHABLE_KEY;
  }
});

test("a shop can be removed together with its computer", async () => {
  const shop = await makeShop();
  await connect(shop.id);
  await (await getDb()).delete(shops).where(eq(shops.id, shop.id));
  assert.equal(await C.getComputer(shop.id), null);
});
