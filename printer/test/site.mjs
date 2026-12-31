// The site as the program sees it: the four addresses with the real code of src/lib behind them, and Supabase's
// Realtime as far as the program uses it. Everything lives in this process, so a test can look at the database.
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "wedesk-shop-"));
process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
delete process.env.S3_ENDPOINT;
const lib = (name) => import(`../../src/lib/${name}.ts`);
export const [auth, shops, jobs, computers, printing, valid, wake, { getDb, ...tables }] = await Promise.all(["auth", "shops", "jobs", "computers", "printing", "validate", "wake", "db/index"].map(lib));
const { WebSocketServer } = createRequire(import.meta.url)("next/dist/compiled/ws");

const body = async (req) => { const parts = []; for await (const p of req) parts.push(p); return parts.length ? JSON.parse(Buffer.concat(parts)) : null; };

/** `down` plays "no internet", `lose` an answer that never arrives, `slow` one that takes so many milliseconds. `asks` keeps what the program said and was told. */
export async function open(port) {
  const site = { asks: [], hellos: [], goodbyes: 0, opened: [], down: false, lose: false, slow: 0, listeners: new Map(), exe: null, base: `http://127.0.0.1:${port}` };
  process.env.REALTIME_URL = site.base;
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";

  const server = createServer(async (req, res) => {
    if (site.down) return req.socket.destroy();
    const send = (status, data) => { res.writeHead(status, { "content-type": "application/json" }); res.end(data === undefined ? undefined : JSON.stringify(data)); };
    try {
      const { pathname } = new URL(req.url, site.base);
      if (pathname === "/api/printer/hello") {
        const input = valid.hello.parse(await body(req));
        const { key, code } = await computers.introduce(input);
        site.hellos.push({ ...input, code });
        return send(200, { key, code, page: `http://${req.headers.host}/connect/${code}` });
      }
      if (pathname === "/realtime/v1/api/broadcast") {
        for (const { topic, event, payload } of (await body(req)).messages) for (const [socket, name] of site.listeners) if (name === `realtime:${topic}`) socket.send(JSON.stringify({ topic: name, event: "broadcast", payload: { event, payload, type: "broadcast" }, ref: null }));
        return send(202);
      }
      if (pathname === "/WeDesk-Printer.exe" && site.exe) return res.end(readFileSync(site.exe));
      if (!pathname.startsWith("/api/printer")) { site.opened.push(pathname); return res.end("<h1>WeDesk</h1>"); }
      const from = await computers.readComputer((req.headers.authorization ?? "").replace("Bearer ", ""));
      if (!from) return send(401, { error: "unknown_computer" });
      if (req.method === "DELETE") {
        site.goodbyes++;
        if (from.shop) await computers.removeComputer(from.shop.id);
        return send(204);
      }
      if (pathname === "/api/printer") {
        const ask = valid.ask.parse(await body(req));
        const answer = await printing.work(from.computer, from.shop, ask);
        if (site.version) answer.version = site.version;
        if (answer.listen) answer.listen.url = answer.listen.url.replace("127.0.0.1", req.headers.host.split(":")[0]); // a pretend phone knows us under another address
        site.asks.push({ at: Date.now(), ask, answer });
        if (site.lose && answer.work) { site.lose = false; return req.socket.destroy(); }
        if (site.slow) await wait(site.slow);
        return send(200, answer);
      }
      const found = await printing.openPrinting(from.shop.id, pathname.split("/").at(-1));
      if (!found) return send(410);
      res.writeHead(200, { "content-length": found.file.size });
      for await (const part of found.body) res.write(part);
      res.end();
    } catch (e) {
      console.error("site:", e.message);
      send(e.name === "ZodError" ? 400 : 500, { error: "server" });
    }
  });
  const sockets = new WebSocketServer({ server, path: "/realtime/v1/websocket" });
  sockets.on("connection", (socket) => {
    site.beats = 0;
    socket.on("message", (raw) => {
      const { topic, event, ref } = JSON.parse(raw);
      if (event === "phx_join") site.listeners.set(socket, topic);
      if (event === "heartbeat") site.beats++;
      socket.send(JSON.stringify({ topic, event: "phx_reply", ref, payload: { status: "ok", response: {} } }));
    });
    socket.on("close", () => site.listeners.delete(socket));
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  site.close = () => { for (const s of site.listeners.keys()) s.terminate(); server.closeAllConnections(); server.close(); };
  return site;
}

export async function makeShop() {
  const slug = `win-${Date.now().toString(36)}`;
  const { userId } = await auth.register({ email: `${slug}@example.test`, password: "correct horse", shopName: "Test shop", slug });
  await shops.updateShop((await shops.findShop(slug)).id, { hours: Array(7).fill({ open: "00:00", close: "23:59" }) });
  return { ...(await shops.findShop(slug)), userId };
}

/** Sends a job as a customer does. files: [{ bytes, type, pages, color, duplex, copies, range }]. */
export async function send(shop, files, note = "") {
  const draft = await jobs.addFiles(shop.id, null, files.map((f) => ({ name: "Secret.pdf", type: f.type ?? "pdf", size: f.bytes.length, pages: f.pages === undefined ? 1 : f.pages, locked: false })));
  const PART = 1024 * 1024;
  for (const [i, id] of draft.ids.entries()) for (let p = 0; p * PART < files[i].bytes.length; p++) await jobs.putPart(id, draft.token, p, files[i].bytes.subarray(p * PART, (p + 1) * PART));
  const { code } = await jobs.submitPrint(shop.id, draft.token, { note, files: files.map((f, i) => ({ id: draft.ids[i], color: f.color ?? false, duplex: f.duplex ?? false, copies: f.copies ?? 1, range: f.range ?? null })) });
  const job = (await jobs.listQueue(shop.id)).find((j) => j.code === code);
  return { id: job.id, code, files: draft.ids, press: async (file) => { const sent = await printing.printJob(shop, job.id, file); await wake.wakeShop(shop.id); return sent; } };
}
export const state = async (shop, job) => { const j = await jobs.getJob(shop.id, job.id); return { status: j.status, files: j.files.map((f) => (f.print ? [f.print.state, f.print.note].filter(Boolean).join(" ") : "never")), pages: j.files.map((f) => f.pages) }; };

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Asks again until the answer is true, and says what it last saw when it never was. */
export async function until(what, check, seconds = 40) {
  let last;
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(150)) if ((last = await check()) === true) return;
  throw new Error(`Waited ${seconds} seconds for: ${what}. Last: ${JSON.stringify(last)}`);
}
