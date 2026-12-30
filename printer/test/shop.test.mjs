// A day in a shop: the finished program on a real Windows, with pretend printers that print into files.
// It installs the program for the Windows user who runs it and removes it at the end. Runs after printer/build.ps1.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { a4, around, draw, png } from "./draw.mjs";
import { box, letter, pdf } from "./pdf.mjs";
import { computers, makeShop, open, printing, send, state, until, wait, wake } from "./site.mjs";

const here = import.meta.dirname;
const build = path.join(here, "../build");
const exe = path.join(build, "app/WeDesk Printer.exe");
const home = path.join(process.env.LOCALAPPDATA, "WeDesk Printer");
const installed = path.join(home, "WeDesk Printer.exe");
const pictures = path.join(build, "pictures");
const paper = path.join(build, "paper");
for (const dir of [pictures, paper]) mkdirSync(dir, { recursive: true });

const shell = (script) => execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", `$ErrorActionPreference='Stop'; ${script}`], { encoding: "utf8" }).trim();
const running = () => Number(shell(`@(Get-Process 'WeDesk Printer' -ErrorAction SilentlyContinue).Count`));
const pause = (name, method = "Pause") => shell(`Invoke-CimMethod -InputObject (Get-CimInstance Win32_Printer -Filter "Name='${name}'") -MethodName ${method} | Out-Null`);
const inQueue = (name) => Number(shell(`@(Get-PrintJob -PrinterName '${name}').Count`));
const log = () => (existsSync(path.join(home, "log.txt")) ? readFileSync(path.join(home, "log.txt"), "utf8") : "");
const start = (...args) => spawn(existsSync(installed) ? installed : exe, args, { detached: true, stdio: "ignore" }).unref();

const LASER = "Pretend laser";
const COLOUR = "Pretend colour";
const out = (name) => path.join(paper, `${name}.pdf`);
/** Reads what a pretend printer has printed: its pages, drawn again by render.exe. keep: also as a picture with this name. */
async function printed(name, color = false, keep = "", left = 0) {
  await until(`paper from ${name}`, () => (existsSync(out(name)) && statSync(out(name)).size > 500 && inQueue(name) === left) || "nothing yet");
  await wait(300);
  const sheet = a4(150, 150, 0);
  const result = await draw(path.join(build, "parts/render.exe"), { file: readFileSync(out(name)), sheet, color });
  assert.equal(result.code, 0, `${name}: ${result.error}`);
  if (keep) writeFileSync(path.join(pictures, `${keep}.png`), png(result.pages[0], sheet, 1));
  return result.pages.map(around);
}
const clear = (name) => rmSync(out(name), { force: true });
/** Of the program's window, whatever lies on top of it. */
const picture = (name) => shell(`Add-Type -AssemblyName System.Drawing;
  Add-Type -Namespace Look -Name User -MemberDefinition '[DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr window, IntPtr dc, uint how); [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect r); public struct Rect { public int L, T, R, B; }';
  $w = @(Get-Process 'WeDesk Printer' | Where-Object { $_.MainWindowHandle -ne 0 })[0].MainWindowHandle; $r = New-Object Look.User+Rect; [Look.User]::GetWindowRect($w, [ref] $r) | Out-Null;
  $b = New-Object Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T); $g = [Drawing.Graphics]::FromImage($b); $dc = $g.GetHdc(); [Look.User]::PrintWindow($w, $dc, 2) | Out-Null; $g.ReleaseHdc($dc); $b.Save('${pictures}\\${name}.png')`);

let site, shop;
before(async () => {
  shell(`Set-Service Spooler -StartupType Automatic; Start-Service Spooler; Add-PrinterDriver -Name 'Microsoft Print To PDF';
    foreach ($n in '${LASER}', '${COLOUR}') { $f = '${paper}\\' + $n + '.pdf'; Add-PrinterPort -Name $f; Add-Printer -Name $n -DriverName 'Microsoft Print To PDF' -PortName $f }`);
  site = await open(4111);
  shop = await makeShop();
});
after(async () => {
  console.log(log());
  if (existsSync(installed)) execFileSync(installed, ["/remove", "/quiet"]);
  site?.close();
  setTimeout(() => process.exit(), 3000).unref();
});

test("installs, asks to be accepted, and shows its printers", async () => {
  start("/site", site.base, "/install");
  await until("hello", () => site.hellos.length > 0, 60);
  const hello = site.hellos[0];
  assert.ok([LASER, COLOUR].every((n) => hello.printers.some((p) => p.name === n)), JSON.stringify(hello.printers));
  assert.ok(existsSync(installed));
  assert.match(shell(`(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run').'WeDesk Printer'`), /^".*WeDesk Printer\.exe"/);
  await wait(1500);
  picture("window-accept");
  await until("the browser with the page to accept it", () => site.opened.includes(`/connect/${hello.code}`) || site.opened, 60).catch((e) => console.log(e.message));
  assert.ok(await computers.acceptComputer(shop.id, hello.code));
  await computers.saveComputer(shop.id, { bw: LASER, color: COLOUR });
  await until("the first question of an accepted computer", () => site.asks.some((a) => a.answer.shop) || site.asks.length);
  await until("the wake-up channel", () => site.asks.some((a) => a.ask.listening) || "not listening");
  assert.ok(log().includes(hello.code) && !log().includes("apikey"), "the log helps and keeps secrets");
  start();
  await wait(3000);
  assert.equal(running(), 1, "opening it again only shows its window");
  picture("window-connected");
  assert.equal(site.hellos.length, 1);
});

test("one press prints everything, with copies, on the right printers", async () => {
  [LASER, COLOUR].forEach(clear);
  const job = await send(shop, [{ bytes: pdf([{ draw: box(100, 600, 200, 100) }, { draw: box(100, 100, 50, 50) }]), pages: 2, copies: 2 }, { bytes: pdf([{ draw: box(300, 300, 100, 100, [1, 0, 0]) }]), color: true }]);
  const pressed = Date.now();
  await job.press();
  await until("ready", async () => { const s = await state(shop, job); return s.status === "ready" || s; });
  console.log(`from the press to "ready": ${Date.now() - pressed} ms`);
  const [bw, colour] = [await printed(LASER), await printed(COLOUR, true)];
  assert.equal(bw.length, 4, "two pages, twice");
  assert.deepEqual(bw.slice(0, 2), bw.slice(2), "1 2 1 2 and not 1 1 2 2");
  const s = 1240 / 595; // 150 dots per inch
  const expected = [100 * s, (842 - 700) * s, 300 * s, (842 - 600) * s];
  assert.ok(bw[0].every((v, i) => Math.abs(v - expected[i]) < 12), `${bw[0]} instead of ${expected}`);
  assert.equal(colour.length, 1);
});

test("a queue of jobs comes out in the order of the presses", async () => {
  const list = [];
  for (let i = 0; i < 6; i++) list.push(await send(shop, [{ bytes: pdf([{ draw: letter(i) }]) }]));
  const order = [3, 0, 5, 1, 4, 2].map((i) => list[i]);
  const from = site.asks.length;
  for (const job of order) await job.press();
  await until("all ready", async () => (await Promise.all(list.map((j) => state(shop, j)))).every((s) => s.status === "ready") || "printing");
  assert.deepEqual(site.asks.slice(from).filter((a) => a.answer.work).map((a) => a.answer.work.file), order.map((j) => j.files[0]));
});

test("one bad file does not stop the others, and a wrong page count is shown", async () => {
  const bad = await send(shop, [{ bytes: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(900, 7)]) }]);
  const liar = await send(shop, [{ bytes: pdf(Array.from({ length: 30 }, () => ({ draw: letter(1) }))), pages: 1 }]);
  const good = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  for (const job of [bad, liar, good]) await job.press();
  await until("the good one", async () => { const s = await state(shop, good); return s.status === "ready" || s; });
  assert.deepEqual((await state(shop, bad)).files, ["failed broken"]);
  const s = await state(shop, liar);
  assert.deepEqual([s.files, s.pages], [["failed pages"], [30]]);
});

test("Stop stops, also in Windows' own queue", async () => {
  const job = await send(shop, [{ bytes: pdf(Array.from({ length: 300 }, (_, i) => ({ draw: letter(i) }))), pages: 300 }]);
  await job.press();
  await until("printing", async () => { const s = await state(shop, job); return s.files[0] === "printing" || s; });
  await wait(1500);
  await printing.stopJob(shop, job.id);
  await wake.wakeShop(shop.id);
  await until("stopped", async () => { const s = await state(shop, job); return s.files[0] === "failed stopped" || s; });
  await until("an empty queue", () => inQueue(LASER) === 0 || inQueue(LASER));

  // The same when every page is already drawn and only the printer is slow.
  pause(LASER);
  const slow = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await slow.press();
  await until("it stands in Windows' queue", () => inQueue(LASER) === 1 || inQueue(LASER));
  await printing.stopJob(shop, slow.id);
  await wake.wakeShop(shop.id);
  await until("stopped", async () => { const s = await state(shop, slow); return s.files[0] === "failed stopped" || s; });
  await until("an empty queue", () => inQueue(LASER) === 0 || inQueue(LASER));
  pause(LASER, "Resume");
});

test("trouble at the printer is told, and passes", async () => {
  pause(LASER);
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await job.press();
  await until("a note", async () => { const s = await state(shop, job); return /^printing \w+/.test(s.files[0]) || s; });
  pause(LASER, "Resume");
  await until("ready", async () => { const s = await state(shop, job); return s.status === "ready" || s; });
});

test("no internet for a while: nothing is lost and nothing is printed twice", async () => {
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await job.press();
  await until("work was handed out", () => site.asks.some((a) => a.answer.work?.file === job.files[0]) || "waiting");
  site.down = true;
  for (const s of site.listeners.keys()) s.terminate();
  await wait(6000);
  site.down = false;
  await until("ready", async () => { const s = await state(shop, job); return s.status === "ready" || s; }, 70);
  assert.equal(site.asks.filter((a) => a.answer.work?.file === job.files[0]).length, 1);
});

test("work that is lost on its way comes again", async () => {
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  site.lose = true;
  await job.press();
  await until("ready", async () => { const s = await state(shop, job); return s.status === "ready" || s; });
  assert.equal(site.lose, false);
});

/** The newest job in the queue of the pretend laser: Suspend, Resume or Remove. */
const newest = (what) => shell(`Get-PrintJob -PrinterName '${LASER}' | Sort-Object Id | Select-Object -Last 1 | ${what}-PrintJob`);

test("slip and test page", async () => {
  await computers.saveComputer(shop.id, { slip: true });
  pause(LASER);
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await job.press();
  await until("slip and file in the queue", () => inQueue(LASER) === 2 || inQueue(LASER));
  clear(LASER);
  newest("Suspend"); // so that the slip stays in the printer's tray for a look
  pause(LASER, "Resume");
  const [slip] = await printed(LASER, false, "paper-slip", 1);
  assert.ok(slip[2] - slip[0] > 800, `the number is large: ${slip}`);
  newest("Resume");
  await until("ready", async () => { const s = await state(shop, job); return s.status === "ready" || s; });

  await printing.printTest(shop.id, "color");
  await wake.wakeShop(shop.id);
  await until("the test page", async () => { const { test } = await computers.getComputer(shop.id); return test.state === "done" || test; });
  assert.equal((await printed(COLOUR, true, "paper-test")).length, 1);
});

test("what somebody takes out of Windows' own print queue is not called printed", async () => {
  pause(LASER);
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await job.press();
  await until("slip and file in the queue", () => inQueue(LASER) === 2 || inQueue(LASER));
  await until("a note", async () => { const s = await state(shop, job); return /^printing \w+/.test(s.files[0]) || s; });
  newest("Remove");
  await until("stopped", async () => { const s = await state(shop, job); return s.files[0] === "failed stopped" || s; });
  await until("the slip is gone too", () => inQueue(LASER) === 0 || inQueue(LASER));
  await computers.saveComputer(shop.id, { slip: false });
  pause(LASER, "Resume");
});

test("a computer that is switched off in the middle does not print again by itself", async () => {
  const job = await send(shop, [{ bytes: pdf(Array.from({ length: 200 }, (_, i) => ({ draw: letter(i) }))), pages: 200 }]);
  await job.press();
  await until("printing", async () => { const s = await state(shop, job); return s.files[0] === "printing" || s; });
  pause(LASER);
  const waiting = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  shell(`Stop-Process -Name 'WeDesk Printer' -Force`);
  await waiting.press();
  await wait(1000);
  start("/tray");
  await until("the note", async () => { const s = await state(shop, job); return s.files[0] === "failed restarted" || s; });
  assert.ok(await computers.getComputer(shop.id), "it is still connected");
  await until("only the new job in Windows' queue", () => inQueue(LASER) === 1 || inQueue(LASER));
  pause(LASER, "Resume");
  await until("what was pressed in between", async () => { const s = await state(shop, waiting); return s.status === "ready" || s; });
});

test("an open program asks once a minute, not all the time", async () => {
  await wait(4000);
  const from = site.asks.length;
  await wait(12_000);
  assert.ok(site.asks.length - from <= 1, `${site.asks.length - from} questions in 12 seconds`);
});

test("a newer version takes over by itself and stays connected", async () => {
  execFileSync("dotnet", ["build", path.join(here, "../app"), "-c", "Release", "--nologo", "-v", "quiet", "-o", path.join(build, "newer"), "-p:Version=1.0.1"], { stdio: "inherit" });
  site.exe = path.join(build, "newer/WeDesk Printer.exe");
  site.version = "1.0.1";
  await wake.wakeShop(shop.id);
  await until("the new version", () => site.asks.at(-1).ask.version === "1.0.1" || site.asks.at(-1).ask.version, 60);
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await job.press();
  await until("ready", async () => { const s = await state(shop, job); return s.status === "ready" || s; });
  assert.equal(running(), 1);
  assert.ok(!existsSync(`${installed}.old`), "the old one is gone");
  assert.equal(site.hellos.length, 1);
});

test("removing it leaves nothing behind and ends its key", async () => {
  execFileSync(installed, ["/remove", "/quiet"]);
  await until("goodbye", () => site.goodbyes === 1 || site.goodbyes);
  await until("no program", () => running() === 0 || running());
  await until("no folder", () => !existsSync(home) || "still there");
  assert.equal(await computers.getComputer(shop.id), null);
  assert.equal(shell(`@(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run').'WeDesk Printer'`), "");
  assert.ok(!existsSync(path.join(process.env.APPDATA, "Microsoft/Windows/Start Menu/Programs/WeDesk Printer.lnk")));
  assert.equal(shell(`@(Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall' -ErrorAction SilentlyContinue | Where-Object { $_.GetValue('DisplayName') -like 'WeDesk*' }).Count`), "0");
});
