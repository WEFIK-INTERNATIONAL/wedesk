// Plays the part of WeDesk Printer: gives render.exe an order and puts its pieces of picture together again.
import { spawn } from "node:child_process";
import { deflateSync } from "node:zlib";

/** A sheet of A4 in a printer with this many dots per inch, and an edge of `margin` dots at 600 dpi that it cannot reach. */
export function a4(dpiX = 600, dpiY = dpiX, margin = 100) {
  const [w, h, l, t] = [Math.round((dpiX * 210) / 25.4), Math.round((dpiY * 297) / 25.4), Math.round((margin * dpiX) / 600), Math.round((margin * dpiY) / 600)];
  return { dpiX, dpiY, width: w, height: h, left: l, top: t, printWidth: w - 2 * l, printHeight: h - 2 * t };
}

const int = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((v, i) => b.writeInt32LE(v, i * 4)); return b; };
const word = (s) => Buffer.concat([Buffer.from([Buffer.byteLength(s)]), Buffer.from(s)]); // .NET's BinaryWriter, up to 127 bytes

/** Resolves to { code, error, count, pages, ms }. A page is a list of pieces. `before`: bytes in front of the order. */
export function draw(exe, { type = "pdf", color = false, range = "", sheet = a4(), file, before = [] }) {
  const started = performance.now();
  const helper = spawn(exe, [], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  const [out, err] = [[], []];
  helper.stdout.on("data", (d) => out.push(d));
  helper.stderr.on("data", (d) => err.push(d));
  helper.stdin.on("error", () => {}); // it may end before it has read everything
  const s = sheet;
  helper.stdin.end(Buffer.concat([Buffer.from(before), int(0x314b4457), word(type), Buffer.from([color ? 1 : 0]), word(range), int(s.dpiX, s.dpiY, s.width, s.height, s.left, s.top, s.printWidth, s.printHeight, file.length), file]));
  return new Promise((resolve, reject) => {
    helper.on("error", reject);
    helper.on("close", (code) => {
      const result = { code, error: Buffer.concat(err).toString().trim(), pages: [], bytes: 0, ms: Math.round(performance.now() - started) };
      const data = Buffer.concat(out);
      result.bytes = data.length;
      if (code !== 0) return resolve(result);
      let at = 0;
      const next = () => data.readInt32LE((at += 4) - 4);
      result.count = { inFile: next(), toPrint: next(), onItsSide: data[at++] === 1 };
      for (let p = 0; p < result.count.toPrint; p++) {
        const page = [];
        while (data[at++] === 1) {
          const piece = { x: next(), y: next(), width: next(), height: next(), zoomX: next(), zoomY: next(), bits: next() };
          const size = stride(piece) * piece.height;
          piece.data = data.subarray(at, (at += size));
          if (piece.data.length !== size) return reject(new Error("a piece is cut off"));
          page.push(piece);
        }
        result.pages.push(page);
      }
      if (at !== data.length) return reject(new Error(`${data.length - at} bytes too many`));
      resolve(result);
    });
  });
}
const stride = (p) => Math.ceil((p.width * p.bits) / 32) * 4;

/** The colour of one of the printer's dots, counted from the corner of the printable area: [red, green, blue]. */
export function dot(page, x, y) {
  for (const p of page) {
    const [c, r] = [Math.floor((x - p.x) / p.zoomX), Math.floor((y - p.y) / p.zoomY)];
    if (c < 0 || r < 0 || c >= p.width || r >= p.height) continue;
    const row = (p.height - 1 - r) * stride(p); // the bottom row comes first
    if (p.bits === 1) return Array(3).fill((p.data[row + (c >> 3)] >> (7 - (c & 7))) & 1 ? 255 : 0);
    if (p.bits === 8) return Array(3).fill(p.data[row + c]);
    return [2, 1, 0].map((i) => p.data[row + c * 3 + i]);
  }
  return [255, 255, 255];
}

/** The smallest rectangle around everything that is not white: [left, top, right, bottom]. */
export function around(page) {
  let [l, t, r, b] = [Infinity, Infinity, -1, -1];
  for (const p of page)
    for (let y = 0; y < p.height; y++)
      for (let x = 0; x < p.width; x++) {
        const [dx, dy] = [p.x + x * p.zoomX, p.y + y * p.zoomY];
        if (dot([p], dx, dy).every((v) => v > 250)) continue;
        [l, t, r, b] = [Math.min(l, dx), Math.min(t, dy), Math.max(r, dx + p.zoomX), Math.max(b, dy + p.zoomY)];
      }
  return [l, t, r, b];
}

/** A picture of the sheet, one dot for `step` dots of the printer. */
export function png(page, sheet, step = 6) {
  const [w, h] = [Math.floor(sheet.width / step), Math.floor(sheet.height / step)];
  const raw = Buffer.alloc((w * 3 + 1) * h, 225); // the edge the printer cannot reach is grey
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const [px, py] = [x * step - sheet.left, y * step - sheet.top];
      if (px >= 0 && py >= 0 && px < sheet.printWidth && py < sheet.printHeight) raw.set(dot(page, px, py), y * (w * 3 + 1) + 1 + x * 3);
    }
  }
  const crcs = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = ~0; for (const v of b) c = crcs[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const part = (name, body) => { const b = Buffer.concat([Buffer.from(name), body]); const n = Buffer.alloc(4), e = Buffer.alloc(4); n.writeUInt32BE(body.length); e.writeUInt32BE(crc(b)); return Buffer.concat([n, b, e]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(raw)), part("IEND", Buffer.alloc(0))]);
}
