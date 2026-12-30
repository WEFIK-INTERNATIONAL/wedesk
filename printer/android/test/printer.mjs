// A pretend printer in the network: speaks IPP, reads PWG Raster and URF, and can run out of paper, be busy or be switched off.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createSafeServer } from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";

const u16 = (v) => Buffer.from([v >> 8, v & 255]);
const i32 = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((v, i) => b.writeInt32BE(v, i * 4)); return b; };
const one = (tag, name, value) => Buffer.concat([Buffer.from([tag]), u16(name.length), Buffer.from(name), u16(value.length), value]);
/** Values as printers send them: true, 5, "word", [600, 600] for dots per inch, { mime }, or a list of these in `many`. */
const attribute = (name, value) => (value?.many ?? [value]).map((v, i) => {
  const n = i ? "" : name;
  if (typeof v === "boolean") return one(0x22, n, Buffer.from([+v]));
  if (typeof v === "number") return one(/state$|operations/.test(name) ? 0x23 : 0x21, n, i32(v));
  if (Array.isArray(v)) return one(0x32, n, Buffer.concat([i32(...v), Buffer.from([3])]));
  if (v.mime) return one(0x49, n, Buffer.from(v.mime));
  if (v.members) return Buffer.concat([one(0x34, n, Buffer.alloc(0)), ...Object.entries(v.members).flatMap(([k, m]) => [one(0x4a, "", Buffer.from(k)), attribute("", m)]), one(0x37, "", Buffer.alloc(0))]);
  return one(/info|name/.test(name) ? 0x42 : 0x44, n, Buffer.from(v));
}).reduce((a, b) => Buffer.concat([a, b]), Buffer.alloc(0));
const reply = (status, group, values = {}) => Buffer.concat([u16(0x0101), u16(status), i32(1), Buffer.from([1]), one(0x47, "attributes-charset", Buffer.from("utf-8")), one(0x48, "attributes-natural-language", Buffer.from("en")), Buffer.from([group]), ...Object.entries(values).map(([k, v]) => attribute(k, v)), Buffer.from([3])]);

/** { operation, values: { name: [values] }, groups: { name: 1 or 2 }, end } or null when the question has not arrived completely. */
function read(b) {
  const q = { operation: b.length > 8 ? b.readUInt16BE(2) : 0, values: {}, groups: {} };
  let [group, last] = [0, ""];
  for (let at = 8; at < b.length; ) {
    const tag = b[at++];
    if (tag === 3) return { ...q, end: at };
    if (tag < 16) { group = tag; continue; }
    if (at + 2 > b.length) return null;
    const n = b.readUInt16BE(at); const name = b.toString("utf8", at + 2, at + 2 + n); at += 2 + n;
    if (at + 2 > b.length) return null;
    const size = b.readUInt16BE(at); const v = b.subarray(at + 2, at + 2 + size); at += 2 + size;
    last = name || last;
    (q.values[last] ??= []).push(tag === 0x21 || tag === 0x23 ? v.readInt32BE(0) : tag === 0x22 ? v[0] === 1 : v.toString());
    q.groups[last] = group;
  }
  return null;
}

/** Pages of a document: { width, height, dpi, bits, color, duplex, tumble, across, along, dot(x, y), box }. */
export function pages(b) {
  const list = [];
  const urf = b.toString("latin1", 0, 7) === "UNIRAST";
  assert.ok(urf || b.toString("latin1", 0, 4) === "RaS2", "neither URF nor PWG Raster");
  const announced = urf ? b.readUInt32BE(8) : null;
  for (let at = urf ? 12 : 4; at < b.length; ) {
    const n = (o) => b.readInt32BE(at + o);
    const p = urf
      ? { bits: b[at], color: b[at + 1] === 1, duplex: b[at + 2] !== 1, tumble: b[at + 2] === 2, width: n(12), height: n(16), dpi: n(20), across: 1, along: 1, of: announced }
      : { bits: n(388), color: n(400) === 19, duplex: n(272) === 1, tumble: n(368) === 1, width: n(372), height: n(376), dpi: n(276), across: n(456), along: n(460), of: n(452), media: b.toString("latin1", at + 1732, at + 1796).replace(/\0.*$/s, "") };
    at += urf ? 32 : 1796;
    const size = p.bits / 8, stride = p.width * size;
    p.data = Buffer.alloc(stride * p.height, 255);
    for (let y = 0; y < p.height; ) {
      const times = b[at++] + 1;
      let x = y * stride;
      const end = x + stride;
      while (x < end) {
        const c = b[at++];
        if (urf && c === 128) break;
        if (c < 128) { for (let i = 0; i <= c; i++, x += size) b.copy(p.data, x, at, at + size); at += size; }
        else { const bytes = (257 - c) * size; b.copy(p.data, x, at, at + bytes); at += bytes; x += bytes; }
      }
      assert.ok(x <= end || (urf && x === end), "a line is too long");
      for (let i = 1; i < times; i++) p.data.copy(p.data, (y + i) * stride, y * stride, end);
      y += times;
    }
    p.dot = (x, y) => [...p.data.subarray((y * p.width + x) * size, (y * p.width + x + 1) * size)];
    let [l, t, r, d] = [Infinity, Infinity, -1, -1];
    for (let y = 0; y < p.height; y++) for (let x = 0; x < stride; x++) if (p.data[y * stride + x] < 250) { l = Math.min(l, x / size | 0); r = Math.max(r, x / size | 0); t = Math.min(t, y); d = y; }
    p.box = [l, t, r, d];
    list.push(p);
  }
  return list;
}

/** What a printer signs for itself: for `safe` below. */
export function certificate() {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "wedesk-printer-")), "own.p12");
  execFileSync("keytool", ["-genkeypair", "-keystore", file, "-storetype", "PKCS12", "-storepass", "password", "-alias", "own", "-keyalg", "RSA", "-keysize", "2048", "-validity", "30", "-dname", "CN=printer"], { stdio: "ignore" });
  return { pfx: readFileSync(file), passphrase: "password" };
}

/** safe: it only takes locked lines (https), with this certificate. */
export async function pretend(port, { name = "Pretend jet", urf = false, color = true, duplex = true, back = "normal", creates = true, dpi = [300], margins = [0, 423], more = {}, speed = 100, queue = 1, safe } = {}) {
  const p = { jobs: [], reasons: [], off: false, mute: false, asked: 0, speed, address: `ipp://127.0.0.1:${port}/ipp/print` };
  const active = () => p.jobs.filter((j) => j.state < 7);
  const stuck = () => p.reasons.some((r) => !/-(report|warning)$/.test(r));
  const about = () => ({
    "printer-state": stuck() ? 5 : active().length ? 4 : 3, "printer-state-reasons": p.reasons.length ? { many: p.reasons } : "none", "printer-info": name,
    "operations-supported": { many: [2, 4, 8, 9, 11, ...(creates ? [5, 6] : [])] }, "document-format-supported": { many: [{ mime: "image/jpeg" }, { mime: urf ? "image/urf" : "image/pwg-raster" }] },
    ...(urf ? { "urf-supported": { many: ["V1.4", "W8", ...(color ? ["SRGB24"] : []), `RS${dpi.join("-")}`, { normal: "DM1", flipped: "DM2", rotated: "DM3", "manual-tumble": "DM4" }[back]] } } : { "pwg-raster-document-resolution-supported": { many: dpi.map((d) => [d, d]) }, "pwg-raster-document-type-supported": { many: ["sgray_8", ...(color ? ["srgb_8"] : [])] }, "pwg-raster-document-sheet-back": back }),
    "color-supported": color, "print-color-mode-supported": { many: ["monochrome", ...(color ? ["color"] : [])] }, "sides-supported": { many: ["one-sided", ...(duplex ? ["two-sided-long-edge", "two-sided-short-edge"] : [])] },
    "print-scaling-supported": { many: ["auto", "none"] }, "media-supported": { many: ["iso_a4_210x297mm", "na_letter_8.5x11in"] }, "media-col-default": { members: { "media-size": { members: { "x-dimension": 21000, "y-dimension": 29700 } }, "media-left-margin": 423 } },
    ...Object.fromEntries(["left", "right", "top", "bottom"].map((s) => [`media-${s}-margin-supported`, { many: margins }])), ...more,
  });
  const print = async (job, start, req) => {
    const parts = [start];
    for await (const part of req) {
      parts.push(part);
      while (stuck() && job.state < 7) await new Promise((r) => setTimeout(r, 50)); // its memory is full, so it stops reading
      if (job.state >= 7) return req.socket.destroy();
    }
    job.data = Buffer.concat(parts);
    job.pages = pages(job.data);
    job.state = 5;
    (async () => {
      for (let i = 0; i < job.pages.length && job.state < 7; ) { await new Promise((r) => setTimeout(r, p.speed)); if (!stuck()) i++, (job.printed = i); }
      if (job.state < 7) job.state = 9;
    })();
  };
  const answer = async (req, res) => {
    if (p.off) return req.socket.destroy();
    let start = Buffer.alloc(0), q = null;
    const it = req[Symbol.asyncIterator]();
    while (!(q = read(start))) { const n = await it.next(); if (n.done) break; start = Buffer.concat([start, n.value]); }
    if (!q) return res.writeHead(400).end();
    p.asked++;
    const rest = { [Symbol.asyncIterator]: () => it, socket: req.socket };
    const say = (b) => { res.writeHead(200, { "content-type": "application/ipp" }); res.end(b); };
    const job = p.jobs.find((j) => j.id === q.values["job-id"]?.[0]);
    if (q.operation === 11) return say(reply(0, 4, about()));
    /** The printer has everything and says so, but nobody hears it. */
    const done = (values) => { if (!p.mute) return say(reply(0, 2, values)); p.mute = false; req.socket.destroy(); };
    if (q.operation === 5 || q.operation === 2) {
      if (active().length >= queue) { if (q.operation === 2) for await (const _ of rest); p.refused = (p.refused ?? 0) + 1; return say(reply(0x0507, 1)); }
      const mine = { id: p.jobs.length + 1, state: 3, asked: q, name: q.values["job-name"]?.[0] };
      p.jobs.push(mine);
      if (q.operation === 5) return say(reply(0, 2, { "job-id": mine.id, "job-state": mine.state }));
      await print(mine, start.subarray(q.end), rest);
      return done({ "job-id": mine.id, "job-state": mine.state });
    }
    if (!job) return say(reply(0x0406, 1));
    if (q.operation === 6) { job.format = q.values["document-format"][0]; await print(job, start.subarray(q.end), rest); return done({ "job-id": job.id, "job-state": job.state }); }
    if (q.operation === 8) { if (job.state < 7) job.state = 7; return say(reply(0, 1)); }
    if (q.operation === 9) return say(reply(0, 2, { "job-id": job.id, "job-state": stuck() && job.state === 5 ? 6 : job.state, "job-impressions-completed": job.printed ?? 0 }));
    say(reply(0x0501, 1));
  };
  const server = safe ? createSafeServer(safe, answer) : createServer(answer);
  server.on("clientError", (_, socket) => socket.destroy());
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  p.close = () => { server.closeAllConnections(); server.close(); };
  return p;
}
