// Takes the pictures of the help page (src/components/help/*.webp) again, after the screens have changed:
//
//   npm install --no-save playwright && npx playwright install chromium
//   npm run build && node scripts/help-pictures.mjs
//
// It starts the finished site on this computer with an empty database of its own, opens a shop, sends files like a
// customer, prints them like WeDesk Printer, and draws the red numbers on what the page explains. It presses the same
// buttons as the steps in src/lib/help.ts, so it stops when one of them is gone. Run it between 9 in the morning and 9 in
// the evening, or the shop in the pictures is closed.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import sharp from "sharp";
import { CHAPTERS } from "../src/lib/help.ts";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const SITE = "http://localhost:3117";
const OUT = new URL("../src/components/help/", import.meta.url).pathname;
const PHONE = { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce", userAgent: "Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36" };

const data = mkdtempSync(path.join(tmpdir(), "wedesk-pictures-"));
const env = { ...process.env, WEDESK_LOCAL: "1", DATA_DIR: data, APP_URL: "https://wedesk.wefik.in", APP_SECRET: "only-for-these-pictures-only-for-these" };
for (const name of ["DATABASE_URL", "S3_ENDPOINT", "SUPABASE_PUBLISHABLE_KEY", "PGLITE_DIR"]) delete env[name];
const site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3117"], { env, stdio: ["ignore", "ignore", "inherit"] });
const browser = await chromium.launch({ executablePath: process.env.CHROME });

// ---------------------------------------------------------------- the camera

/**
 * A picture of the page with numbered red frames. `marks` are what is framed, in the order of the explanations. A second
 * word says where the number goes, so that it covers nothing: "right", "below", "right below", "middle" or "after".
 */
async function shoot(page, name, marks, { height } = {}) {
  const explained = CHAPTERS.flatMap((c) => c.groups.flatMap((g) => g.entries)).find((e) => e.picture?.name === name)?.picture.marks.length;
  if (explained !== marks.length) throw new Error(`${name}: ${marks.length} numbers here, ${explained} explanations in src/lib/help.ts`);
  await page.evaluate(() => document.activeElement?.blur?.());
  if (height) await page.setViewportSize({ width: 360, height });
  await page.waitForTimeout(700);
  const boxes = [];
  for (const [what, side = "left"] of marks.map((m) => [m].flat())) {
    const box = await what.first().boundingBox();
    if (!box) throw new Error(`${name}: mark ${boxes.length + 1} is not on the page`);
    boxes.push({ ...box, side });
  }
  await page.evaluate((list) => {
    const layer = document.createElement("div");
    layer.id = "marks";
    layer.style.cssText = "position:fixed;inset:0;z-index:99999;pointer-events:none";
    list.forEach((b, i) => {
      const pad = 3, frame = document.createElement("div"), dot = document.createElement("div");
      const left = Math.max(3, b.x - pad), top = Math.max(3, b.y - pad), right = Math.min(innerWidth - 3, b.x + b.width + pad), bottom = Math.min(innerHeight - 3, b.y + b.height + pad);
      frame.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px;border:3px solid #c8102e;border-radius:9px;box-sizing:border-box`;
      const x = Math.min(innerWidth - 27, Math.max(1, b.side === "after" ? right + 3 : b.side.includes("right") ? right - 14 : b.side === "middle" ? (left + right) / 2 - 13 : left - 12));
      const y = Math.min(innerHeight - 27, Math.max(1, b.side === "after" ? (top + bottom) / 2 - 13 : b.side.includes("below") ? bottom - 13 : top - 13));
      dot.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:26px;height:26px;border-radius:50%;background:#c8102e;color:#fff;font:800 15px/26px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff`;
      dot.textContent = i + 1;
      layer.append(frame, dot);
    });
    document.body.append(layer);
  }, boxes);
  const file = path.join(OUT, `${name}.webp`);
  const { size, height: h } = await sharp(await page.screenshot()).webp({ quality: 82, effort: 6, smartSubsample: true }).toFile(file);
  await page.evaluate(() => document.getElementById("marks").remove());
  if (height) await page.setViewportSize(PHONE.viewport);
  console.log(name, `${h / 2} high,`, Math.round(size / 1024), "KB");
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });

// ---------------------------------------------------------------- what customers send

/** Enough of a PDF for WeDesk to accept it and to count its pages. */
const pdf = (pages) => Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count ${pages}>>endobj\ntrailer<</Root 1 0 R>>\n${"%".repeat(180_000)}`);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(900_000, 7)]);
const file = (name, pages) => ({ name, mimeType: name.endsWith("pdf") ? "application/pdf" : "image/jpeg", buffer: name.endsWith("pdf") ? pdf(pages) : jpg });

async function send(page, files, { color, both, copies = 1, note } = {}) {
  await page.goto(`${SITE}/s/your-shop`);
  await page.getByRole("link", { name: "Send files to print" }).click();
  await page.getByLabel("Choose files").setInputFiles(files);
  if (color) await page.getByText("Colour", { exact: true }).click();
  if (both) await page.getByText("Both sides", { exact: true }).click();
  for (let i = 1; i < copies; i++) await button(page, "One copy more").click();
  if (note) await page.getByLabel("Note for the shop (optional)").fill(note);
  await button(page, "Send").click();
  await page.waitForURL(/\/job\//);
  await page.waitForTimeout(1100); // one after the other, so that the list keeps this order
  return (await page.locator("main .digits").first().innerText()).trim();
}

// ---------------------------------------------------------------- what WeDesk Printer does

const printers = [{ name: "Laser printer", color: false, duplex: true }, { name: "Colour printer", color: true, duplex: false }];
const call = (way, key, body) => fetch(`${SITE}/api/printer${way}`, { method: "POST", headers: { "content-type": "application/json", ...(key && { authorization: `Bearer ${key}` }) }, body: JSON.stringify(body) }).then((r) => r.json());
/** Asks for work once and says what has become of the last one. */
const ask = (key, { reports = [], holding = [], ready = true } = {}) => call("", key, { version: "1.0.0", listening: false, ready, reports, holding, printers });

// ---------------------------------------------------------------- the walk

try {
  for (let i = 0; ; i++) {
    const up = await fetch(`${SITE}/api/health`).then((r) => r.ok, () => false);
    if (up) break;
    if (i > 60) throw new Error("The site does not start. Was it built with npm run build?");
    await wait(500);
  }

  const shop = await (await browser.newContext(PHONE)).newPage();
  await shop.addInitScript(() => {
    localStorage.setItem("wedesk:asked-messages", "1"); // the question whether the phone should get messages
    navigator.canShare = () => true; // as on a real phone
    navigator.share = async () => {};
  });
  await shop.goto(SITE);
  await shop.getByLabel("Type your shop's name and see it below").fill("Your Shop");
  await button(shop, "Open my shop").first().click();
  await shop.getByLabel("Email").fill("owner@example.com");
  await shop.getByLabel("Password", { exact: true }).fill("only for pictures");
  await button(shop, "Open my shop").click();
  await shop.waitForURL(`${SITE}/dashboard`);

  await link(shop, "Add your print prices").click();
  await shop.waitForURL(/settings/);
  const prices = shop.locator("#prices"), hours = shop.locator("#hours"), about = shop.locator("#shop");
  for (const [name, rupees] of [["bwSingle", "2"], ["bwDouble", "3"], ["colorSingle", "10"]]) await prices.locator(`[name=${name}]`).fill(rupees);
  await button(prices, "Save").click();
  await prices.getByText("Saved.").waitFor();
  await hours.getByLabel("Sunday", { exact: true }).check();
  await button(hours, "Use Monday's times for every open day").click();
  await button(hours, "Save").click();
  await hours.getByText("Saved.").waitFor();
  await about.getByLabel("Address").fill("Station Road, next to the post office");
  await button(about, "Save").click();
  await about.getByText("Saved.").waitFor();

  await shop.goto(`${SITE}/dashboard`);
  await shoot(shop, "start", [
    link(shop, "Open my shop page"),
    [shop.locator("li", { hasText: "Add your print prices" }), "right"],
    [shop.locator("aside label").first(), "right below"],
    link(shop, "Help"),
  ]);

  await link(shop, "Choose the services you offer").click();
  await shop.getByText("Tick what you offer and type your charge").waitFor();
  for (const [name, charge] of [["PAN card, new", "100"], ["Passport-size photos", "40"], ["Lamination", "20"]]) {
    await shop.getByLabel(name, { exact: true }).check();
    await shop.locator("li", { hasText: name }).getByLabel("Your charge ₹").fill(charge);
  }
  await button(shop, "Add ticked services").click();
  await shop.getByText("your charge ₹20").waitFor();

  const customer = await (await browser.newContext(PHONE)).newPage();
  await customer.goto(`${SITE}/s/your-shop`);
  await shoot(customer, "page", [
    customer.getByRole("navigation", { name: "Language" }),
    [customer.locator("header h1"), "after"],
    [customer.getByText(/^Open now/), "after"],
    [customer.getByRole("link", { name: "Send files to print" }), "right"],
    [customer.locator("dl").first(), "right"],
    [link(customer, "Check a number"), "right"],
    [customer.locator("section[aria-labelledby=services] ul").first(), "right"],
  ], { height: 800 });

  // Connect a computer.
  const hello = await call("/hello", null, { name: "Shop computer", system: "windows", version: "1.0.0", printers });
  await shop.goto(`${SITE}/connect/${hello.code}`);
  await shoot(shop, "accept", [
    shop.locator("#ask"),
    [shop.locator("section[aria-labelledby=ask] .digits"), "right"],
    button(shop, "Yes, accept"),
    [button(shop, "No"), "right"],
  ], { height: 560 });
  await button(shop, "Yes, accept").click();
  await ask(hello.key);
  await shop.getByText("Connected", { exact: true }).waitFor();
  await shoot(shop, "printer", [
    [shop.locator("section[aria-label='Connected device'] div", { has: shop.locator("h2") }).last(), "right"],
    [shop.locator("#bw"), "right"],
    [button(shop, "Print a test page").first(), "right"],
    [shop.locator("#color"), "right"],
    [shop.locator("label", { hasText: "Print new jobs without a press" }).locator("input"), "left"],
    [shop.locator("label", { hasText: "Print the number before each job" }).locator("input"), "left"],
  ], { height: 1150 });

  // A morning's work: finished jobs for History.
  const finish = async (code, price, how) => {
    await ask(hello.key);
    await shop.goto(`${SITE}/dashboard`);
    await shop.getByPlaceholder("Type a job number").fill(code);
    await shop.getByLabel(/^(Estimate|Price), ₹$/).fill(price);
    await button(shop, how).click();
    await shop.getByText(`${code} finished`).waitFor();
  };
  await finish(await send(customer, file("Resume.pdf", 2)), "4", "Cash");
  await finish(await send(customer, file("Admit card.pdf", 1), { copies: 2 }), "4", "UPI");
  await finish(await send(customer, file("Passport photos.jpg"), { color: true }), "40", "Cash");
  await finish(await send(customer, file("Class notes.pdf", 30), { both: true }), "45", "Pays later");

  // What is on the list now.
  const first = await send(customer, file("Marksheet.pdf", 2));
  const second = await send(customer, file("Bank statement.pdf", 6), { both: true });
  const noted = await send(customer, file("Project report.pdf", 24), { both: true, copies: 2, note: "Spiral binding, please" });
  await send(customer, file("Family photo.jpg"), { color: true });
  await send(customer, file("Ticket.pdf", 1));
  await shop.goto(`${SITE}/dashboard`);
  await ask(hello.key);
  await shop.reload();
  await button(shop, `Print ${first}`).click();
  await shop.waitForTimeout(700);
  let given = await ask(hello.key);
  await ask(hello.key, { reports: [{ file: given.work.file, state: "done", note: null }] });
  await shop.waitForTimeout(700);
  await button(shop, `Print ${second}`).click();
  await shop.waitForTimeout(700);
  given = await ask(hello.key);
  await shop.reload();
  const slip = (code) => shop.locator("li.slip", { hasText: code });
  await shoot(shop, "list", [
    [shop.getByPlaceholder("Type a job number"), "left"],
    [button(shop, "Turn the new-job sound off"), "right"],
    shop.getByRole("group", { name: "Show only" }),
    [slip(noted).locator(".stub-left"), "below"],
    [slip(noted).locator(".stub-right"), "middle"],
    [button(shop, `Print ${noted}`), "right"],
    [button(shop, `Stop ${second}`), "right"],
  ], { height: 800 });

  // One job from inside.
  await shop.getByPlaceholder("Type a job number").fill(noted);
  await shop.getByText("Note from the customer").waitFor();
  await shoot(shop, "job", [
    shop.getByRole("group", { name: "Status" }),
    [shop.locator("div", { hasText: /^Note from the customer/ }).last(), "right"],
    button(shop, "Print"),
    shop.getByRole("list", { name: "Print settings" }),
    [button(shop, "View"), "left"],
    [shop.getByPlaceholder("For example: pays on Friday"), "right"],
    [shop.getByLabel(/^(Estimate|Price), ₹$/), "right"],
    [shop.getByRole("group", { name: "Take payment and finish the job" }), "right"],
  ], { height: 1010 });

  // The printer needs somebody.
  await ask(hello.key, { holding: [given.work.file], ready: false, reports: [{ file: given.work.file, state: "printing", note: "paper" }] });
  await shop.goto(`${SITE}/dashboard`);
  await shop.getByPlaceholder("Type a job number").fill(second);
  const paper = shop.getByRole("region", { name: "Printing" });
  await paper.getByText("Out of paper").waitFor();
  await shoot(shop, "paper", [
    [paper.locator("strong"), "right"],
    [link(shop, "More help"), "after"],
    [button(shop, "Stop printing"), "right"],
  ], { height: 560 });

  await shop.goto(`${SITE}/dashboard/history`);
  await shoot(shop, "history", [
    shop.locator("h1 + div"),
    [shop.locator("section[aria-label=Money] p").first(), "right"],
    [shop.locator("section[aria-label=Money] ul"), "right"],
    shop.getByRole("search"),
    [shop.locator("tbody tr").first(), "right"],
  ], { height: 940 });

  // The rest of the steps, without a picture.
  await shop.goto(`${SITE}/dashboard/qr`);
  await link(shop, "A4 poster").click();
  await shop.waitForURL(/poster\?size=a4/);
  await shop.getByRole("button", { name: /^Print/ }).waitFor();
  console.log("All steps work.");
} finally {
  await browser.close();
  site.kill();
  await wait(500);
  rmSync(data, { recursive: true, force: true });
}
