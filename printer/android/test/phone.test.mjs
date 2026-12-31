// The whole app on a pretend phone: needs adb with one running emulator, and ../build.sh --debuggable with build/lib/x86_64.
// The phone reaches this computer as 10.0.2.2. Pictures of its screen are kept in ../build/pictures.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { box, letter, pdf } from "../../test/pdf.mjs";
import { computers, getDb, makeShop, open, printing, send, shops, state, tables, until, wait, wake } from "../../test/site.mjs";
import { certificate, pretend } from "./printer.mjs";

const here = import.meta.dirname;
const APP = "in.wefik.wedesk.printer";
const pictures = path.join(here, "../build/pictures");
mkdirSync(pictures, { recursive: true });
const adb = (...args) => execFileSync("adb", args, { maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"], timeout: 240_000 }); // a pretend phone can also freeze
const shell = (line) => adb("shell", line).toString().trim();
const api = Number(shell("getprop ro.build.version.sdk"));
const picture = (name) => writeFileSync(path.join(pictures, `android-${api}-${name}.png`), adb("exec-out", "screencap", "-p"));
const sample = (name) => readFileSync(path.join(here, "../../test/samples", name));

/** What is on the screen: [{ kind, text, x, y }]. Right after its start a phone is sometimes too busy to say it. */
function seen(tries = 10) {
  const xml = shell("rm -f /sdcard/seen.xml; uiautomator dump /sdcard/seen.xml > /dev/null 2>&1; cat /sdcard/seen.xml || sleep 1");
  if (!xml && tries > 1) return seen(tries - 1);
  return [...xml.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?class="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)]
    .map(([, text, kind, about, l, t, r, b]) => ({ kind, text: (text || about).replaceAll("&amp;", "&").replaceAll("&#10;", "\n"), x: (+l + +r) >> 1, y: (+t + +b) >> 1 }));
}
const [width, height] = /(\d+)x(\d+)/.exec(shell("wm size")).slice(1).map(Number);
const roll = (up) => shell(`input swipe ${width / 2} ${height * (up ? 0.7 : 0.3)} ${width / 2} ${height * (up ? 0.3 : 0.7)} 200`);
async function find(words, exactly = false) {
  let hit;
  let tries = 0;
  await until(`"${words}" on the screen`, () => {
    const all = seen();
    const same = (text) => (exactly ? text === words.toLowerCase() : text.startsWith(words.toLowerCase()));
    hit = all.find((n) => same(n.text.toLowerCase()) && n.y < height * 0.93);
    if (hit) return true;
    if (++tries > 2) roll(tries % 12 < 7);
    return all.map((n) => n.text).filter(Boolean);
  }, 60);
  return hit;
}
const tap = async (words, exactly) => { const n = await find(words, exactly); shell(`input tap ${n.x} ${n.y}`); };
const front = () => shell(`am start -n ${APP}/.MainActivity`);
const log = (...more) => adb("logcat", "-d", "-t", "400", "AndroidRuntime:E", "DEBUG:F", "ActivityManager:W", ...more, "*:S").toString().slice(-8000);
/** As Android does it when it needs the memory, and perhaps already has done. */
const end = () => shell(`p=$(pidof ${APP}); [ -z "$p" ] || kill -9 $p`);
/** As it really happens: somebody opens another app, the memory runs short, and Android is busy while ours comes back. Up to Android 11 it then often drops our service again. */
const crowd = () => shell(`p=$(pidof ${APP}); [ -z "$p" ] || kill -9 $p; sleep 0.8; for s in "" WIFI_ DATE_ DISPLAY_ SOUND_ LOCALE_ SECURITY_ ACCESSIBILITY_; do am start -a android.settings.\${s}SETTINGS > /dev/null 2>&1; done`);
const install = () => adb("install", "-r", path.join(here, "../build/WeDesk-Printer.apk"));
const down = "svc power stayon false; dumpsys battery unplug; input keyevent 223; dumpsys deviceidle enable; dumpsys deviceidle force-idle";
const up = "dumpsys deviceidle unforce; dumpsys battery reset; svc power stayon true; input keyevent 224; input keyevent 82";
const ready = (job, seconds = 60) => until("ready", async () => { const s = await state(shop, job); return s.status === "ready" || s; }, seconds).catch((e) => { console.log(crash()); throw e; });
const crash = () => shell(`logcat -d -b crash | grep -B3 -A30 ${APP} | tail -60 || true`);
const healthy = () => assert.equal(crash(), "", "it never crashed");
const near = (got, want, by = 4) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= by), `${got} instead of ${want}`);

let site, shop, jet, connected = false;
/** A test that makes no sense on a phone that never connected. */
const then = (name, work, options = {}) => test(name, options, (t) => (connected ? work(t) : t.skip("it never connected")));
before(async () => {
  site = await open(4222);
  shop = await makeShop();
  jet = await pretend(4231);
  // Or it may not end an app, and on old ones not call out names in the network. A phone that has just started may refuse it at first.
  await until("a shell with all rights", () => { try { adb("root"); return true; } catch (e) { return e.message; } }, 60);
  adb("wait-for-device");
  install();
  if (api >= 33) shell(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
  if (api >= 33) shell("echo '_ --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line; am set-debug-app --persistent com.android.chrome"); // no welcome
  shell("settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; svc power stayon true; input keyevent 82");
});
after(async () => {
  console.log(log());
  for (const s of [site, jet]) s?.close();
  setTimeout(() => process.exit(), 3000).unref();
});

test("connects to a shop", async () => {
  shell(`am start -n ${APP}/.MainActivity --es site ${site.base.replace("127.0.0.1", "10.0.2.2")}`);
  await find("Print from this phone");
  picture("1-off");
  await tap("Connect to my shop");
  await until("hello", () => site.hellos.length === 1, 60);
  await until("the browser with the page to accept it", () => site.opened.includes(`/connect/${site.hellos[0].code}`) || site.opened, 30).catch((e) => console.log(e.message));
  picture("2-browser");
  end(); // a phone with little memory makes room for the browser
  await wait(1000);
  front();
  const code = `${site.hellos[0].code.slice(0, 4)} ${site.hellos[0].code.slice(4)}`;
  await find(code).catch(() => (front(), find(code)));
  picture("2-accept");
  console.log(`it calls itself "${site.hellos[0].name}"`);
  assert.ok(await computers.acceptComputer(shop.id, site.hellos[0].code));
  await find("Test shop");
  await until("the wake-up line", () => site.asks.at(-1).ask.listening || "not listening");
  const add = async () => {
    await tap("Add a printer by its address");
    await find("Address of the printer");
    const field = seen().find((n) => n.kind.endsWith("EditText"));
    shell(`input tap ${field.x} ${field.y}; input text 10.0.2.2:4231`);
    picture("3-address");
    await tap("Add", true);
    await until("the printer", async () => { const { printers } = await computers.getComputer(shop.id); return printers.some((p) => p.name === "Pretend jet" && p.color && p.duplex) || printers; }, 25);
  };
  await add().catch(add); // the Wi-Fi of a phone that has just started comes and goes
  await computers.saveComputer(shop.id, { bw: "Pretend jet", color: "Pretend jet" });
  await find("Pretend jet");
  picture("4-on");
  roll(true);
  picture("5-on-below");
  connected = true;
});

then("finds a printer that calls out its name, also when another one has gone, and prints on it", async () => {
  const near = await pretend(4232, { name: "Pretend neighbour", safe: certificate() });
  const [dir, sdk] = [mkdtempSync(path.join(tmpdir(), "wedesk-near-")), process.env.ANDROID_HOME];
  const [android, tools] = [path.join(sdk, "platforms/android-36/android.jar"), path.join(sdk, "build-tools", readdirSync(path.join(sdk, "build-tools")).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1))];
  execFileSync("javac", ["--release", "17", "-encoding", "UTF-8", "-cp", android, "-d", dir, path.join(here, "Neighbour.java")]);
  execFileSync(path.join(tools, "d8"), ["--min-api", "26", "--lib", android, "--output", dir, ...readdirSync(dir).map((f) => path.join(dir, f))]);
  adb("push", path.join(dir, "classes.dex"), "/data/local/tmp/neighbour.dex");
  const neighbour = spawn("adb", ["shell", "CLASSPATH=/data/local/tmp/neighbour.dex app_process / Neighbour 'Pretend neighbour' 6310 10.0.2.2 4232 Gone"], { stdio: ["ignore", "inherit", "inherit"] });
  try {
    await until("the printer", async () => { const { printers } = await computers.getComputer(shop.id); return printers.some((p) => p.name === "Pretend neighbour") || printers; }, 60);
    await computers.saveComputer(shop.id, { bw: "Pretend neighbour" });
    const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
    await job.press();
    await ready(job);
    assert.equal(near.jobs.length, 1);
    await find("Pretend neighbour");
    picture("7-two");
  } catch (e) {
    console.log(`it was asked ${near.asked} times\n${log("NsdService:V", "System.out:V")}`);
    throw e;
  } finally {
    await computers.saveComputer(shop.id, { bw: "Pretend jet" });
    neighbour.kill();
    near.close();
  }
});

then("prints a PDF with a form, both sides, twice", async () => {
  const field = "<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /V (FILLED IN) /DA (/Helv 24 Tf 0 g) /Rect [100 500 400 540] /F 4 >>";
  const file = pdf([{ extra: "/Annots [5 0 R]" }, { draw: box(100, 600, 200, 100) }, { draw: letter(3) }], { catalog: "/AcroForm << /Fields [5 0 R] /NeedAppearances true /DR << /Font << /Helv 3 0 R >> >> /DA (/Helv 24 Tf 0 g) >>", more: [field] });
  const job = await send(shop, [{ bytes: file, pages: 3, duplex: true, copies: 2 }]);
  const pressed = Date.now();
  await job.press();
  await ready(job);
  console.log(`from the press to "ready": ${Date.now() - pressed} ms`);
  const { pages } = jet.jobs.at(-1);
  assert.deepEqual(pages.map((p) => p.box[2] < 0), [false, false, false, true, false, false, false, true]);
  const s = 2380 / 595, top = (3507 - 842 * s) / 2;
  near(pages[1].box, [50 + 100 * s, top + 142 * s, 50 + 300 * s, top + 242 * s]);
  assert.ok(pages[0].box[2] - pages[0].box[0] > 400, "the words in the field");
});

then("prints photos the way they were taken, and says what it cannot print", async () => {
  const photo = await send(shop, [{ bytes: sample("turned.jpg"), type: "jpg", color: true }]);
  await photo.press();
  await ready(photo);
  const [page] = jet.jobs.at(-1).pages;
  const [l, t, r, b] = page.box;
  assert.ok(Math.abs((b - t) / (r - l) - 1.5) < 0.02 && l >= 92 && t >= 92, `${page.box}`);
  const corner = page.dot(r - 30, t + 30);
  assert.ok(corner[0] > 150 && corner[1] < 80, `the red corner is at the top right, not ${corner}`);
  const locked = await send(shop, [{ bytes: sample("locked.pdf") }]);
  const bad = await send(shop, [{ bytes: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(900, 7)]) }]);
  const good = await send(shop, [{ bytes: sample("clear.png"), type: "png" }]);
  for (const job of [locked, bad, good]) await job.press();
  await ready(good);
  assert.deepEqual([(await state(shop, locked)).files, (await state(shop, bad)).files], [["failed locked"], ["failed broken"]]);
});

then("a sheet with the number comes before each job when the shop wants it", async () => {
  await computers.saveComputer(shop.id, { slip: true });
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }, { draw: letter(2) }]), pages: 2 }]);
  await job.press();
  await ready(job);
  await computers.saveComputer(shop.id, { slip: false });
  const tall = jet.jobs.at(-1).pages.map((p) => p.box[3] - p.box[1]);
  assert.ok(tall.length === 3 && tall[0] < 1200 && tall[1] > 2000 && tall[2] > 2000, `${tall}`);
});

then("tells what is wrong with the printer", async () => {
  jet.reasons = ["media-empty-error"];
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await job.press();
  await until("paper", async () => { const s = await state(shop, job); return s.files[0] === "printing paper" || s; });
  roll(false);
  await find("Out of paper");
  picture("6-paper");
  jet.reasons = [];
  await ready(job);
});

then("prints with the screen off and the phone asleep", async () => {
  console.log(shell(down));
  console.log("asleep:", shell("dumpsys deviceidle get deep"));
  await wait(5000);
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  const pressed = Date.now();
  await job.press();
  await ready(job, 90).catch((e) => console.log("not left out of battery saving:", e.message));
  shell(`dumpsys deviceidle whitelist +${APP}`); // what the button in the app asks for
  const next = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await next.press();
  await ready(next, 90);
  console.log(`asleep, from the press to "ready": ${Date.now() - pressed} ms for both`);
  console.log(shell(`dumpsys deviceidle whitelist -${APP}`)); // the rest is for the phone of somebody who has refused that
  assert.ok(!shell("dumpsys deviceidle whitelist").includes(APP));
  shell(up);
});

const held = () => shell("dumpsys power | grep '_LOCK.*wedesk:print' || true");
const opens = () => shops.updateShop(shop.id, { hours: Array(7).fill({ open: "00:00", close: "23:59" }) });
async function closes() {
  assert.ok(held(), "it stays awake while the shop is open");
  await shops.updateShop(shop.id, { hours: Array(7).fill(null) });
  await (await getDb()).update(tables.jobs).set({ changedAt: new Date(0) }); // whoever has printed within the last hour is still there
  await wake.wakeShop(shop.id);
  await until("nothing to do", () => site.asks.at(-1).answer.next === 300 || site.asks.at(-1).answer);
  shell("input keyevent 3");
  await until("nothing that keeps it awake", () => !held() || held(), 60);
}

then("may sleep when the shop closes, and stays awake when it opens", async () => {
  await closes();
  await opens();
  await wait(12_000); // from Android 14 on it takes a while until the app has really left the screen
  front(); // it stays awake for half a minute to ask the site, which says that the shop is open
  await until("the shop is open", () => site.asks.at(-1).answer.next < 300 || site.asks.at(-1).answer);
  await wait(40_000);
  assert.ok(held(), "also when the half minute is over");
});

then("a sleeping phone wakes up by itself every 10 to 18 minutes while the shop is closed", async () => {
  await closes();
  shell(down);
  await wait(5000);
  const since = Date.now();
  // An alarm makes it build a new line to Supabase. The question before that says that there is none.
  const woken = () => site.asks.find((a) => a.at > since && !a.ask.listening);
  await until("the alarm", () => Boolean(woken()) || site.asks.slice(-3).map((a) => [Math.round((a.at - since) / 1000), a.ask.listening]), 1100).catch((e) => { console.log(shell(`dumpsys alarm | grep -A3 ${APP}`)); throw e; });
  console.log(`woke up after ${Math.round((woken().at - since) / 1000)} seconds`);
  assert.ok(woken().at - since > 500_000, "not by the alarm");
  await opens();
  shell(up);
}, { skip: !process.env.NIGHT });

then("goes on by itself after Android has ended it for want of memory, and after an update", async () => {
  shell("input keyevent 3"); // home, so that nobody looks at it
  await wait(15_000); // for some seconds an app that was on the screen may do more than others
  for (const over of [end, crowd, install]) {
    const before = shell(`pidof ${APP}`), at = Date.now();
    over();
    const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
    await job.press();
    await ready(job, 150);
    console.log(`"${over.name}": printed after ${Math.round((Date.now() - at) / 1000)} seconds`);
    assert.notEqual(shell(`pidof ${APP}`), before);
  }
  assert.equal(site.hellos.length, 1, "it is still connected");
});

then("comes back when Android has dropped only its service", async () => {
  shell("input keyevent 3");
  await wait(15_000);
  const at = Date.now();
  shell(`am stop-service -n ${APP}/.PrintService || true`); // it says "Service stopped" and calls that an error
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await job.press();
  await ready(job, 90);
  console.log(`dropped: printed after ${Math.round((Date.now() - at) / 1000)} seconds`);
});

then("comes back every time that Android ends it", async () => {
  const took = [], dropped = new Set();
  for (let i = 0; i < process.env.KILLS; i++) {
    shell("input keyevent 3");
    await wait(62_000); // when it is ended twice within a minute, Android waits longer on purpose
    const at = Date.now();
    crowd();
    const back = () => site.asks.find((a) => a.at > at && a.ask.fresh);
    await until("it asks again", () => Boolean(back()), 150).catch(() => {});
    took.push(back() ? Math.round((back().at - at) / 1000) : "never");
    if (!back()) front(), await wait(5000);
    for (const line of shell("logcat -d | grep 'Stopping service due to app idle.*PrintService' || true").split("\n").filter(Boolean)) dropped.add(line);
  }
  console.log(`came back after ${took.join(", ")} seconds, though Android dropped it ${dropped.size} times`);
  assert.ok(!took.includes("never"));
}, { skip: !process.env.KILLS });

then("goes on by itself after the phone was switched off", async () => {
  if (api >= 30) console.log(shell(`dumpsys activity exit-info ${APP} | grep reason= | grep -v DrawService | sort | uniq -c`)); // why Android has ended it so far
  healthy(); // a restart forgets both
  adb("reboot");
  await wait(5000);
  adb("wait-for-device");
  const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }]);
  await job.press();
  await ready(job, 240);
  assert.equal(site.hellos.length, 1, "it is still connected");
  await until("the phone is awake", () => shell("getprop sys.boot_completed") === "1" || "starting", 120);
}, { skip: !process.env.REBOOT });

then("disconnects", async () => {
  if (api >= 33) shell(`pm revoke ${APP} android.permission.POST_NOTIFICATIONS`); // which also ends the app
  front();
  if (api >= 33) await find("Allow notifications");
  picture("8-no-notifications");
  await tap("Disconnect this phone");
  await tap("Disconnect", true);
  await until("goodbye", () => site.goodbyes === 1 || site.goodbyes);
  await find("Print from this phone");
  assert.equal(await computers.getComputer(shop.id), null);
  assert.equal(shell(`dumpsys activity services ${APP} | grep -c isForeground=true || true`), "0");
  await wait(35_000); // its last search for printers is over by then
  healthy();
});
