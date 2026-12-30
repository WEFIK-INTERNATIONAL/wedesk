// Plays the program, to try the tests' own site without Windows: node printer/test/pretend.mjs
import assert from "node:assert/strict";
import { computers, makeShop, open, send, state, until, wait } from "./site.mjs";
import { letter, pdf } from "./pdf.mjs";

const site = await open(4111);
const shop = await makeShop();
const post = (path, key, data) => fetch(site.base + path, { method: "POST", headers: { ...(key && { authorization: `Bearer ${key}` }) }, body: JSON.stringify(data) }).then(async (r) => [r.status, await r.json()]);
const [, { key, code }] = await post("/api/printer/hello", null, { name: "PRETEND", version: "1.0.0", printers: [{ name: "A", color: false, duplex: true }] });
await computers.acceptComputer(shop.id, code);
const ask = (more = {}) => post("/api/printer", key, { version: "1.0.0", listening: true, ready: true, reports: [], ...more }).then(([, a]) => a);
const { listen } = await ask({ fresh: true });
let heard = 0;
const ws = new WebSocket(listen.url);
await new Promise((r) => (ws.onopen = r));
ws.onmessage = (m) => (heard += JSON.parse(m.data).event === "broadcast");
ws.send(JSON.stringify({ topic: listen.topic, event: "phx_join", payload: {}, ref: "1" }));
await wait(200);
const job = await send(shop, [{ bytes: pdf([{ draw: letter(1) }]) }, { bytes: Buffer.concat([pdf([{}]), Buffer.alloc(2_500_000)]) }]);
await job.press();
await until("the wake-up", () => heard === 1 || heard, 3);
for (let i = 0; i < 2; i++) {
  const { work } = await ask();
  const file = await fetch(`${site.base}/api/printer/files/${work.file}`, { headers: { authorization: `Bearer ${key}` } });
  assert.equal(file.status, 200);
  assert.ok((await file.arrayBuffer()).byteLength > 500);
  await ask({ ready: false, reports: [{ file: work.file, state: "done", note: null }] });
}
assert.deepEqual(await state(shop, job), { status: "ready", files: ["done", "done"], pages: [1, 1] });
site.down = true;
await assert.rejects(ask());
site.down = false;
assert.equal((await ask()).work, null);
console.log("the tests' own site works");
process.exit(0);
