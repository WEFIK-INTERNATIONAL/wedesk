// The app's core against the real server code and a pretend printer, on any computer with Java. PDFium: ../jni/build.sh host
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { box, letter, pdf, text } from "../../test/pdf.mjs";
import { computers, makeShop, open, printing, send, state, until, wait, wake } from "../../test/site.mjs";
import { certificate, pages, pretend } from "./printer.mjs";

const here = import.meta.dirname;
const tmp = mkdtempSync(path.join(tmpdir(), "wedesk-phone-"));
const core = path.join(here, "../core/in/wefik/wedesk/printer");
const memory = path.join(tmp, "memory");
const sample = (name) => readFileSync(path.join(here, "../../test/samples", name));

let site, shop, jet, laser, desk, said;
function start(...more) {
  said = [];
  desk = spawn("java", ["-cp", [path.join(tmp, "classes"), process.env.CLASSPATH].filter(Boolean).join(":"), `-Djava.library.path=${path.join(here, "../build/host")}`, ...more, "in.wefik.wedesk.printer.Desk", site.base, memory, `Pretend jet=${jet.address}`, `Pretend laser=${laser.address}`, "Nowhere=ipp://127.0.0.1:99999/ipp/print"], { stdio: ["pipe", "pipe", "inherit"] });
  let rest = "";
  desk.stdout.on("data", (d) => { const lines = (rest + d).split("\n"); rest = lines.pop(); said.push(...lines.map((l) => JSON.parse(l))); });
}
const stop = () => new Promise((r) => { desk.on("exit", r); desk.kill("SIGKILL"); });
const tell = (line) => desk.stdin.write(`${line}\n`);
const ready = (job, seconds) => until("ready", async () => { const s = await state(shop, job); return s.status === "ready" || s; }, seconds);
const is = (job, want, seconds) => until(want, async () => { const s = await state(shop, job); return s.files[0] === want || s; }, seconds);
const look = () => wake.wakeShop(shop.id);
const near = (got, want, by = 3) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= by), `${got} instead of ${want}`);

before(async () => {
  execFileSync("javac", ["--release", "17", "-encoding", "UTF-8", "-d", path.join(tmp, "classes"), ...readdirSync(core).map((f) => path.join(core, f)), path.join(here, "Desk.java")], { stdio: "inherit" });
  site = await open(4222);
  shop = await makeShop();
  jet = await pretend(4231);
  laser = await pretend(4232, { name: "Pretend laser", color: false, urf: true, dpi: [300, 600], back: "rotated", margins: [420], creates: false });
  start();
});
after(async () => {
  await stop();
  for (const s of [site, jet, laser]) s?.close();
  rmSync(tmp, { recursive: true, force: true });
  setTimeout(() => process.exit(), 3000).unref();
});

test("asks to be accepted, shows its printers, and remembers its shop", async () => {
  await wait(1500);
  assert.equal(site.hellos.length, 0, "nothing happens before somebody presses Connect");
  tell("connect");
  await until("hello", () => site.hellos.length === 1);
  const [hello] = site.hellos;
  assert.equal(hello.system, "android");
  await until("the code", () => said.at(-1)?.code === hello.code || said);
  await stop(); // Android makes room for the browser
  start();
  await until("the same code again", () => said.at(-1)?.code === hello.code || said, 10);
  assert.ok(await computers.acceptComputer(shop.id, hello.code));
  await until("the shop", () => said.at(-1).shop === "Test shop" || said.at(-1), 10);
  const wanted = [{ name: "Pretend jet", color: true, duplex: true }, { name: "Pretend laser", color: false, duplex: true }];
  await until("both printers", async () => { const c = await computers.getComputer(shop.id); return JSON.stringify([...c.printers].sort((a, b) => (a.name < b.name ? -1 : 1))) === JSON.stringify(wanted) || c.printers; });
  await computers.saveComputer(shop.id, { bw: "Pretend jet", color: "Pretend jet" });
  await until("the wake-up line", () => site.asks.at(-1).ask.listening || "not listening");
  await stop();
  start();
  await until("the shop again", () => said.at(-1)?.shop === "Test shop" || said, 10);
  assert.equal(site.hellos.length, 1);
});

test("one press prints everything, with copies, in colour and in black and white", async () => {
  const job = await send(shop, [
    { bytes: pdf([{ draw: box(100, 600, 200, 100) }, { draw: box(100, 100, 50, 50) }]), pages: 2, copies: 2 },
    { bytes: pdf([{ draw: box(300, 300, 100, 100, [1, 0, 0]) }]), color: true },
  ]);
  const pressed = Date.now();
  await job.press();
  await ready(job);
  console.log(`from the press to "ready": ${Date.now() - pressed} ms`);
  const [bw, colour] = jet.jobs.slice(-2);
  assert.deepEqual([bw.name, colour.name], [`WeDesk ${job.code}, 1 of 2`, `WeDesk ${job.code}, 2 of 2`]);
  assert.equal(bw.pages.length, 4);
  assert.deepEqual(bw.pages.slice(0, 2).map((p) => p.box), bw.pages.slice(2).map((p) => p.box), "1 2 1 2 and not 1 1 2 2");
  const [p] = bw.pages;
  assert.deepEqual([p.width, p.height, p.dpi, p.bits, p.color, p.duplex, p.of, p.media], [2480, 3507, 300, 8, false, false, 4, "iso_a4_210x297mm"]);
  const edge = 50, s = (2480 - 2 * edge) / 595, top = (3507 - 842 * s) / 2; // 4.23 mm at 300 dots per inch
  near(p.box, [edge + 100 * s, top + 142 * s, edge + 300 * s, top + 242 * s], 4);
  assert.deepEqual([colour.pages.length, colour.pages[0].color, colour.pages[0].bits], [1, true, 24]);
  near(colour.pages[0].dot(...[350, 842 - 350].map((v, i) => Math.round((i ? top : edge) + v * s))), [255, 0, 0]);
  assert.deepEqual([colour.asked.values["print-color-mode"], colour.asked.groups["print-color-mode"], colour.asked.values["print-scaling"], colour.asked.values.sides], [["color"], 2, ["none"], ["one-sided"]]);
});

test("both sides: every copy starts on a new sheet, and the back is as the printer wants it", async () => {
  const sheet = (n) => box(40, 780, 60, 40) + text(200, 400, 40, String(n)); // a mark at the top left
  const odd = await send(shop, [{ bytes: pdf([1, 2, 3].map((n) => ({ draw: sheet(n) }))), pages: 3, duplex: true, copies: 2 }]);
  await odd.press();
  await ready(odd);
  const plain = jet.jobs.at(-1);
  assert.deepEqual(plain.asked.values.sides, ["two-sided-long-edge"]);
  assert.equal(plain.pages.length, 8);
  assert.deepEqual(plain.pages.map((p) => p.box[2] < 0), [false, false, false, true, false, false, false, true], "the fourth and the eighth are empty");
  assert.ok(plain.pages.every((p) => p.duplex && !p.tumble && p.across === 1 && p.along === 1));

  const wide = await send(shop, [{ bytes: pdf([1, 2].map((n) => ({ box: [842, 595], draw: box(20, 520, 60, 40) }))), pages: 2, duplex: true }]);
  await wide.press();
  await ready(wide);
  assert.deepEqual(jet.jobs.at(-1).asked.values.sides, ["two-sided-short-edge"]);
  assert.ok(jet.jobs.at(-1).pages.every((p) => p.tumble));
  assert.ok(jet.jobs.at(-1).pages[0].box[1] > 3000 && jet.jobs.at(-1).pages[0].box[0] < 400, "turned to the left: its top left corner is at the bottom left");

  await computers.saveComputer(shop.id, { bw: "Pretend laser" });
  const turned = await send(shop, [{ bytes: pdf([1, 2].map(() => ({ draw: box(40, 780, 60, 40) }))), pages: 2, duplex: true }]);
  await turned.press();
  await ready(turned);
  const [front, back] = laser.jobs.at(-1).pages;
  assert.deepEqual([front.dpi, front.bits, front.of, front.width, front.height, front.duplex], [600, 8, 2, 4960, 7015, true]);
  near(back.box, [front.width - 1 - front.box[2], front.height - 1 - front.box[3], front.width - 1 - front.box[0], front.height - 1 - front.box[1]]);
  await computers.saveComputer(shop.id, { bw: "Pretend jet" });
});

test("every way of turning the back of a sheet", async () => {
  // back, short edge: is the back mirrored across, is it upside down
  const table = [["flipped", false, false, true], ["flipped", true, true, false], ["manual-tumble", true, true, true], ["manual-tumble", false, false, false], ["rotated", true, false, false], ["rotated", false, true, true]];
  for (const [i, back] of ["flipped", "manual-tumble", "rotated"].entries()) {
    const p = await pretend(4240 + i, { name: `Back ${back}`, back });
    tell(`add 127.0.0.1:${4240 + i}`);
    await until("the printer", async () => (await computers.getComputer(shop.id)).printers.some((x) => x.name === `Back ${back}`) || "not yet");
    await computers.saveComputer(shop.id, { bw: `Back ${back}` });
    for (const [, short, across, along] of table.filter(([b]) => b === back)) {
      const job = await send(shop, [{ bytes: pdf([1, 2].map(() => ({ box: short ? [842, 595] : [595, 842], draw: box(20, 520, 60, 40) }))), pages: 2, duplex: true }]);
      await job.press();
      await ready(job);
      const [a, b] = p.jobs.at(-1).pages;
      assert.deepEqual([a.across, a.along, b.across, b.along], [1, 1, across ? -1 : 1, along ? -1 : 1], `${back} ${short}`);
      const flip = (from, to, size, yes) => (yes ? [size - 1 - to, size - 1 - from] : [from, to]);
      const [l, r] = flip(a.box[0], a.box[2], a.width, across), [t, d] = flip(a.box[1], a.box[3], a.height, along);
      near(b.box, [l, t, r, d]);
    }
    tell(`remove Back ${back}`);
    p.close();
  }
  await computers.saveComputer(shop.id, { bw: "Pretend jet" });
});

test("a printer that only takes a locked line, with a certificate of its own", async () => {
  const p = await pretend(4245, { name: "Pretend safe", safe: certificate() });
  tell("found Pretend safe=ipp://127.0.0.1:4245/ipp/print");
  await until("the printer", async () => (await computers.getComputer(shop.id)).printers.some((x) => x.name === "Pretend safe") || "not yet");
  await computers.saveComputer(shop.id, { bw: "Pretend safe" });
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }, { draw: letter(2) }]), pages: 2 }]);
  await job.press();
  await ready(job);
  assert.equal(p.jobs.at(-1).pages.length, 2);
  await computers.saveComputer(shop.id, { bw: "Pretend jet" });
  tell("remove Pretend safe");
  p.close();
});

test("a Wi-Fi that leads nowhere is no obstacle when the printer can be reached another way", async () => {
  tell("nowhere"); // stays like this, so the other tests have to manage too
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await job.press();
  await ready(job);
});

test("photos follow the phone, forms and stamps are there, and only the pages asked for", async () => {
  const photo = await send(shop, [{ bytes: sample("clear.png"), type: "png", color: true }]);
  await photo.press();
  await ready(photo);
  const [l, , r] = jet.jobs.at(-1).pages[0].box;
  near([r - l], [625], 6); // 200 dots of the picture at 96 for each inch
  const five = await send(shop, [{ bytes: pdf([1, 2, 3, 4, 5].map((n) => ({ draw: box(100, 100, 50 * n, 50) }))), pages: 5, range: "2-3, 5" }]);
  await five.press();
  await ready(five);
  assert.deepEqual(jet.jobs.at(-1).pages.map((p) => Math.round((p.box[2] - p.box[0]) / 200)), [2, 3, 5]);
  const field = "<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /V (FILLED IN) /DA (/Helv 24 Tf 0 g) /Rect [100 500 400 540] /F 4 >>";
  const form = await send(shop, [{ bytes: pdf([{ extra: "/Annots [5 0 R]" }], { catalog: "/AcroForm << /Fields [5 0 R] /NeedAppearances true /DR << /Font << /Helv 3 0 R >> >> /DA (/Helv 24 Tf 0 g) >>", more: [field] }) }]);
  await form.press();
  await ready(form);
  assert.ok(jet.jobs.at(-1).pages[0].box[2] > 500, "the words in the field");
});

test("what cannot be printed says why and does not hold up the others", async () => {
  const bad = await send(shop, [{ bytes: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(900, 7)]) }]);
  const locked = await send(shop, [{ bytes: sample("locked.pdf") }]);
  const liar = await send(shop, [{ bytes: pdf(Array.from({ length: 30 }, () => ({ draw: letter(1) }))), pages: 1 }]);
  const good = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  const before = jet.jobs.length;
  for (const job of [bad, locked, liar, good]) await job.press();
  await ready(good);
  assert.deepEqual([(await state(shop, bad)).files, (await state(shop, locked)).files], [["failed broken"], ["failed locked"]]);
  const s = await state(shop, liar);
  assert.deepEqual([s.files, s.pages], [["failed pages"], [30]]);
  assert.equal(jet.jobs.length, before + 1);
});

test("a printer that takes one job at a time gets them one after another", async () => {
  jet.speed = 700;
  const list = [];
  for (let i = 0; i < 4; i++) list.push(await send(shop, [{ bytes: pdf([{ draw: letter(i) }]) }]));
  const order = [2, 0, 3, 1].map((i) => list[i]);
  for (const job of order) await job.press();
  await Promise.all(list.map((j) => ready(j)));
  assert.deepEqual(jet.jobs.slice(-4).map((j) => j.name), order.map((j) => `WeDesk ${j.code}`));
  assert.ok(jet.jobs.slice(-4).every((j) => j.state === 9));
  assert.ok(jet.refused > 0, "it was busy");
  jet.speed = 100;
});

test("out of paper in the middle: it is told, passes, and can be stopped", async () => {
  jet.reasons = ["media-empty-error"];
  const waits = await send(shop, [{ bytes: pdf(Array.from({ length: 12 }, (_, i) => ({ draw: letter(i) }))), pages: 12 }]);
  await waits.press();
  await is(waits, "printing paper");
  await until("the phone's own screen", () => /^Out of paper/.test(said.at(-1).line) || said.at(-1));
  jet.reasons = ["media-low-report"];
  await ready(waits);
  assert.equal(jet.jobs.at(-1).pages.length, 12);

  jet.reasons = ["media-jam"];
  const stopped = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await stopped.press();
  await is(stopped, "printing jam");
  await printing.stopJob(shop, stopped.id);
  await look();
  await is(stopped, "failed stopped");
  assert.equal(jet.jobs.at(-1).state, 7, "and the printer has forgotten it");
  jet.reasons = [];

  const there = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  jet.speed = 3000;
  await there.press();
  await until("it prints", () => jet.jobs.at(-1).name === `WeDesk ${there.code}` && jet.jobs.at(-1).state === 5);
  jet.jobs.at(-1).state = 7; // somebody presses Cancel at the printer
  await is(there, "failed stopped");
  jet.speed = 100;
});

test("a printer that is switched off is told, and it goes on when it is back", async () => {
  jet.off = true;
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await job.press();
  await is(job, "printing offline");
  assert.ok((await computers.getComputer(shop.id)).printers.some((p) => p.name === "Pretend jet"), "it stays in the list");
  jet.off = false;
  await ready(job);

  jet.speed = 5000;
  const cut = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await cut.press();
  await until("it prints", () => jet.jobs.at(-1).name === `WeDesk ${cut.code}` && jet.jobs.at(-1).state === 5);
  jet.off = true;
  await is(cut, "printing offline");
  jet.off = false;
  await is(cut, "printing");
  await printing.stopJob(shop, cut.id);
  await look();
  await is(cut, "failed stopped");
  jet.speed = 100;
});

test("the printer's last answer is lost: the paper is out, so nobody is told otherwise", async () => {
  for (const [printer, name] of [[jet, "Pretend jet"], [laser, "Pretend laser"]]) { // the second one gives a job its number only in that answer
    await computers.saveComputer(shop.id, { bw: name });
    const before = printer.jobs.length;
    printer.mute = true;
    const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
    await job.press();
    await ready(job);
    assert.deepEqual([printer.mute, printer.jobs.length], [false, before + 1], name);
  }
  await computers.saveComputer(shop.id, { bw: "Pretend jet" });
});

test("no internet for a while and an answer that is lost: nothing is missing, nothing comes twice", async () => {
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  site.lose = true;
  await job.press();
  await ready(job);
  const next = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  jet.speed = 3000;
  await next.press();
  await until("it prints", () => jet.jobs.at(-1).name === `WeDesk ${next.code}`);
  site.down = true;
  for (const s of site.listeners.keys()) s.terminate();
  await wait(6000);
  site.down = false;
  await ready(next, 70);
  assert.deepEqual(jet.jobs.slice(-2).map((j) => j.name), [`WeDesk ${job.code}`, `WeDesk ${next.code}`]);
  jet.speed = 100;
});

test("slip and test page", async () => {
  await computers.saveComputer(shop.id, { slip: true });
  const job = await send(shop, [{ bytes: pdf([1, 2].map((n) => ({ draw: letter(n) }))), pages: 2, duplex: true, copies: 2 }]);
  await job.press();
  await ready(job);
  assert.deepEqual(jet.jobs.at(-1).pages.map((p) => p.box[2] < 0), [false, true, false, false, false, false], "the slip has a sheet of its own");
  await computers.saveComputer(shop.id, { slip: false });
  await printing.printTest(shop.id, "color");
  await look();
  await until("the test page", async () => { const { test } = await computers.getComputer(shop.id); return test.state === "done" || test; });
  const [page] = jet.jobs.at(-1).pages;
  near(page.box, [50, 80, 2430, 3427], 40);
});

test("an open app asks once a minute, and the printer is left alone when there is nothing to do", async () => {
  await wait(3000);
  const [questions, asked] = [site.asks.length, jet.asked];
  await wait(8000);
  assert.ok(site.asks.length - questions <= 1 && jet.asked - asked <= 1, `${site.asks.length - questions} and ${jet.asked - asked} questions`);
});

test("the wake-up line stays open when there is always something to hear", async () => {
  for (const end = Date.now() + 28_000; Date.now() < end; await wait(3000)) await look();
  assert.ok(site.beats > 0, "Supabase hangs up on somebody who says nothing for a minute");
});

test("ended while the site is still answering, it opens no line any more", async () => {
  await stop();
  await until("no line", () => site.listeners.size === 0);
  site.slow = 1500;
  const before = site.asks.length;
  start();
  await until("a question", () => site.asks.length > before);
  tell("end");
  await wait(3000);
  site.slow = 0;
  assert.equal(site.listeners.size, 0);
  await stop();
  start();
  await until("the wake-up line", () => site.listeners.size === 1 || site.listeners.size);
});

test("CUPS' own pretend printer understands us", { skip: !["/usr/sbin/ippeveprinter", "/usr/bin/ippeveprinter"].some(existsSync) }, async () => {
  const dir = mkdtempSync(path.join(tmp, "cups-"));
  const cups = spawn("ippeveprinter", ["-2", "-s", "60,60", "-r", "off", "-n", "localhost", "-p", "4250", "-k", "-d", dir, "-f", "image/pwg-raster,image/jpeg", "CUPS"], { stdio: "ignore", env: { ...process.env, PATH: `${process.env.PATH}:/usr/sbin` } });
  try {
    await wait(1500);
    tell("add ipp://localhost:4250/ipp/print");
    await until("the printer", async () => (await computers.getComputer(shop.id)).printers.some((p) => p.name.startsWith("CUPS")) || (await computers.getComputer(shop.id)).printers, 20);
    const name = (await computers.getComputer(shop.id)).printers.find((p) => p.name.startsWith("CUPS")).name;
    await computers.saveComputer(shop.id, { bw: name });
    const job = await send(shop, [{ bytes: pdf([1, 2, 3].map((n) => ({ draw: letter(n) }))), pages: 3, duplex: true }]);
    await job.press();
    await ready(job);
    const [file] = readdirSync(dir).filter((f) => f.endsWith(".pwg"));
    assert.deepEqual(pages(readFileSync(path.join(dir, file))).map((p) => [p.duplex, p.box[2] > 1000]), [[true, true], [true, true], [true, true]]);
  } finally {
    cups.kill();
    await computers.saveComputer(shop.id, { bw: "Pretend jet" });
  }
});

test("Disconnect ends the key, here and there", async () => {
  tell("disconnect");
  await until("goodbye", () => site.goodbyes === 1);
  await until("no shop", () => said.at(-1).kind === "OFF" || said.at(-1));
  assert.equal(await computers.getComputer(shop.id), null);
  tell("connect");
  await until("hello", () => site.hellos.length === 2);
  assert.ok(await computers.acceptComputer(shop.id, site.hellos[1].code));
  await until("the shop", () => said.at(-1).shop === "Test shop" || said.at(-1), 10);
  await computers.removeComputer(shop.id); // and the other way round
  await until("it hears of it", () => (said.at(-1).kind === "OFF" && /no longer/.test(said.at(-1).line)) || said.at(-1), 70);
});
