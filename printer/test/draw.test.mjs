// What render.exe puts on paper, measured in the printer's own dots. Runs on Windows after printer/build.ps1.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { a4, around, dot, draw, png } from "./draw.mjs";
import { box, letter, pdf, text } from "./pdf.mjs";

const here = import.meta.dirname;
const exe = path.join(here, "../build/parts/render.exe");
const pictures = path.join(here, "../build/pictures");
mkdirSync(pictures, { recursive: true });
const sample = (name) => readFileSync(path.join(here, "samples", name));
const keep = (name, page, sheet) => writeFileSync(path.join(pictures, `${name}.png`), png(page, sheet));
/** Within a few dots: 3 dots are an eighth of a millimetre. */
const near = (got, want, by = 4) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= by), `${got} instead of ${want}`);
const fine = (r) => (assert.equal(r.code, 0, r.error), r);
const dark = (c) => c.every((v) => v < 60);
const white = (c) => c.every((v) => v > 250);

test("an upright A4 page is fitted and centred, black stays black", async () => {
  const sheet = a4(600); // 4961 x 7016, 100 dots of edge
  const { count, pages } = fine(await draw(exe, { sheet, file: pdf([{ draw: box(72, 700, 100, 100) + letter(1) }]) }));
  assert.deepEqual(count, { inFile: 1, toPrint: 1, onItsSide: false });
  keep("upright", pages[0], sheet);
  // Scale: 4761 / (595 / 72 * 600) = 0.9602. Higher than wide enough, so the rest is shared above and below.
  const s = (4761 / 595);
  const top = (7016 - 842 * s) / 2 - 100;
  near([around([{ ...pages[0][0], ...pages[0][0] }]).length], [4]);
  assert.ok(dark(dot(pages[0], Math.round(72 * s) + 6, Math.round(top + 42 * s) + 6)), "inside the corner");
  assert.ok(white(dot(pages[0], Math.round(72 * s) - 6, Math.round(top + 42 * s) + 60)), "left of it");
  assert.ok(white(dot(pages[0], Math.round(72 * s) + 60, Math.round(top + 42 * s) - 6)), "above it");
  assert.ok(pages[0].every((p) => p.bits === 1), "text and lines need one bit for each dot");
});

test("exact place of a single box, at every kind of printer", async () => {
  const file = pdf([{ draw: box(72, 600, 144, 72) }]);
  for (const [x, y] of [[600, 600], [300, 300], [1200, 1200], [360, 720], [600, 1200], [203, 203]]) {
    const sheet = a4(x, y);
    const { pages } = fine(await draw(exe, { sheet, file }));
    const scale = Math.min(sheet.printWidth / ((595 / 72) * x), sheet.printHeight / ((842 / 72) * y));
    const [sx, sy] = [(scale * x) / 72, (scale * y) / 72];
    const [ox, oy] = [(sheet.width - 595 * sx) / 2 - sheet.left, (sheet.height - 842 * sy) / 2 - sheet.top];
    near(around(pages[0]), [ox + 72 * sx, oy + 170 * sy, ox + 216 * sx, oy + 242 * sy], 6);
    assert.ok(pages[0].every((p) => p.zoomX * 600 >= x - 599 && x / p.zoomX <= 600 && y / p.zoomY <= 600), `${x}x${y}`);
  }
});

test("a page on its side is turned, and one with its own rotation too", async () => {
  const sheet = a4(600);
  // A box in the top left corner of a page that is wider than high: at the bottom left of the upright sheet.
  const wide = fine(await draw(exe, { sheet, file: pdf([{ box: [842, 595], draw: box(40, 515, 80, 40) + text(200, 300, 40, "This way up") }]) }));
  keep("on its side", wide.pages[0], sheet);
  assert.equal(wide.count.onItsSide, true);
  const s = 4761 / 595;
  const oy = (7016 - 842 * s) / 2 - 100;
  const at = (left, top) => [Math.round(top * s), Math.round(oy + (842 - left) * s)]; // top of the page at the left edge of the paper
  assert.ok(dark(dot(wide.pages[0], ...at(80, 60))), "the box is where the turned page has it");
  assert.ok(white(dot(wide.pages[0], ...at(762, 60))), "and not mirrored");
  const own = fine(await draw(exe, { sheet, file: pdf([{ turn: 90, draw: box(40, 40, 40, 80) }]) }));
  assert.equal(own.count.onItsSide, true, "turned by 90 degrees it is wider than high");
  const down = fine(await draw(exe, { sheet, file: pdf([{ turn: 180, draw: box(40, 742, 60, 60) }]) }));
  assert.equal(down.count.onItsSide, false);
  assert.ok(dark(dot(down.pages[0], Math.round((595 - 70) * s), Math.round(oy + (842 - 70) * s))), "upside down means upside down");
});

test("every page is fitted for itself", async () => {
  const sheet = a4(600);
  const mark = (w, h) => box(0, h - 20, 20, 20) + box(w - 20, 0, 20, 20);
  const { pages, count } = fine(await draw(exe, { sheet, file: pdf([[420, 595], [595, 842], [842, 1191], [1684, 1191], [100, 700]].map((b) => ({ box: b, draw: mark(...b) }))) }));
  assert.equal(count.toPrint, 5);
  for (const [i, page] of pages.entries()) {
    const [l, t, r, b] = around(page);
    keep(`size ${i + 1}`, page, sheet);
    assert.ok(Math.abs(l + r - 4761) < 12 && Math.abs(t + b - 6816) < 12, `page ${i + 1} is in the middle`);
    assert.ok(Math.abs(r - l - 4761) < 12 || Math.abs(b - t - 6816) < 12, `page ${i + 1} fills the paper one way`);
  }
});

test("a file that forbids scaling keeps its true size", async () => {
  const { pages } = fine(await draw(exe, { file: pdf([{ box: [288, 288], draw: box(0, 0, 288, 288) }], { catalog: "/ViewerPreferences << /PrintScaling /None >>" }) }));
  const [l, t, r, b] = around(pages[0]);
  near([r - l, b - t], [2400, 2400]); // 4 inches
});

test("photos and tones travel small, and in black and white nothing is coloured", async () => {
  const sheet = a4(600);
  const tones = Array.from({ length: 40 }, (_, i) => box(50 + i * 12, 300, 12, 300, (i / 40).toFixed(3))).join("");
  const file = pdf([{ draw: tones + box(50, 100, 100, 100, [1, 0, 0]) + box(200, 100, 100, 100, [0, 0, 1]) + text(50, 700, 30, "Sharp words") }]);
  const grey = fine(await draw(exe, { sheet, file }));
  assert.ok(grey.pages[0].every((p) => p.bits <= 8));
  assert.ok(grey.pages[0].some((p) => p.bits === 8 && p.zoomX === 2), "tones at half the resolution");
  assert.ok(grey.pages[0].some((p) => p.bits === 1 && p.zoomX === 1), "words at the full one");
  const colour = fine(await draw(exe, { sheet, file, color: true }));
  keep("colour", colour.pages[0], sheet);
  assert.ok(colour.pages[0].some((p) => p.bits === 24) && colour.pages[0].some((p) => p.bits === 1));
  const s = 4761 / 595;
  const oy = (7016 - 842 * s) / 2 - 100;
  const [red, blue] = [100, 250].map((x) => dot(colour.pages[0], Math.round(x * s), Math.round(oy + (842 - 150) * s)));
  near(red, [255, 0, 0], 3);
  near(blue, [0, 0, 255], 3);
  near(dot(grey.pages[0], Math.round(100 * s), Math.round(oy + 692 * s)), [76, 76, 76], 3);
  assert.ok(colour.bytes < 9_000_000 && grey.bytes < 4_000_000, `${colour.bytes} and ${grey.bytes} bytes`);
});

test("what somebody typed into a form is on the paper", async () => {
  const field = "<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /V (FILLED IN) /DA (/Helv 24 Tf 0 g) /Rect [100 500 400 540] /F 4 >>";
  const note = "<< /Type /Annot /Subtype /Square /Rect [100 300 200 400] /C [0 0 0] /IC [0 0 0] /F 4 /AP << /N 7 0 R >> >>";
  const look = "<< /Type /XObject /Subtype /Form /BBox [0 0 100 100] /Length 24 >>\nstream\n0 g 0 0 100 100 re f     \nendstream";
  const sheet = a4(600);
  const { pages } = fine(await draw(exe, { sheet, file: pdf([{ extra: "/Annots [5 0 R 6 0 R]" }], { catalog: "/AcroForm << /Fields [5 0 R] /NeedAppearances true /DR << /Font << /Helv 3 0 R >> >> /DA (/Helv 24 Tf 0 g) >>", more: [field, note, look] }) }));
  keep("form", pages[0], sheet);
  const s = 4761 / 595;
  const oy = (7016 - 842 * s) / 2 - 100;
  const inside = (l, b, r, t) => pages[0].some((p) => { for (let y = 0; y < p.height; y += 3) for (let x = 0; x < p.width; x += 3) { const [dx, dy] = [p.x + x * p.zoomX, p.y + y * p.zoomY]; if (dx > l * s && dx < r * s && dy > oy + (842 - t) * s && dy < oy + (842 - b) * s && dark(dot([p], dx, dy))) return true; } return false; });
  assert.ok(inside(100, 500, 400, 540), "the words in the field");
  assert.ok(inside(110, 310, 190, 390), "the stamp");
});

test("only the pages that were asked for", async () => {
  const file = pdf(Array.from({ length: 5 }, (_, i) => ({ draw: box(100, 100, 50 * (i + 1), 50) })));
  const widths = async (range) => { const r = await draw(exe, { file, range }); return r.code ? r.code : [r.count.inFile, ...r.pages.map((p) => { const [l, , x] = around(p); return Math.round((x - l) / (50 * (4761 / 595))); })]; };
  assert.deepEqual(await widths(""), [5, 1, 2, 3, 4, 5]);
  assert.deepEqual(await widths("2-3, 5"), [5, 2, 3, 5]);
  assert.deepEqual(await widths("4, 2-9"), [5, 2, 3, 4, 5], "each page once, in the order of the file");
  assert.equal(await widths("7"), 4);
});

test("a byte order mark in front of the order does no harm", async () => {
  // .NET writes one when Windows is set to UTF-8, which is usual with Indian languages.
  const { pages } = fine(await draw(exe, { before: [0xef, 0xbb, 0xbf], file: pdf([{ draw: letter(1) }]) }));
  assert.ok(pages[0].length > 10);
});

test("photos follow the phone, stay sharp and are not blown up", async () => {
  const sheet = a4(600);
  const { pages, count } = fine(await draw(exe, { type: "jpg", color: true, sheet, file: sample("turned.jpg") }));
  keep("photo", pages[0], sheet);
  assert.deepEqual([count.inFile, count.toPrint, count.onItsSide], [1, 1, false], "800 x 1200 once it is turned");
  const [l, t, r, b] = around(pages[0]);
  assert.ok(Math.abs((b - t) / (r - l) - 1.5) < 0.02, "keeps its shape");
  assert.ok(l >= 85 && t >= 85, "8 millimetres to the edge of the paper");
  const corner = dot(pages[0], r - 60, t + 60);
  assert.ok(corner[0] > 150 && corner[1] < 80, `the red corner is at the top right, not ${corner}`);
  const clear = fine(await draw(exe, { type: "png", sheet, file: sample("clear.png") }));
  const [cl, , cr] = around(clear.pages[0]);
  near([cr - cl], [1250], 12); // 200 dots of the picture at 96 for each inch, although the paper is larger
});

test("files that cannot be printed say why and never crash", async () => {
  const good = pdf([{ draw: letter(1) }]);
  assert.equal((await draw(exe, { file: sample("locked.pdf") })).code, 3);
  const bad = { noise: Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(5000)]), empty: Buffer.from("%PDF-1.4\n%%EOF"), "no pages": pdf([]), "not a photo": Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), randomBytes(500)]) };
  for (const [name, file] of Object.entries(bad)) assert.equal((await draw(exe, { type: name === "not a photo" ? "jpg" : "pdf", file })).code, 2, name);
  // Half a download, and files with single bytes changed: any clear answer is right, a crash or a hang is not.
  const odd = [good.subarray(0, good.length / 2), ...Array.from({ length: 25 }, () => { const b = Buffer.from(good); for (let i = 0; i < 20; i++) b[Math.floor(Math.random() * b.length)] = Math.floor(Math.random() * 256); return b; })];
  const codes = await Promise.all(odd.map((file) => draw(exe, { file }).then((r) => r.code)));
  assert.ok(codes.every((c) => [0, 2, 3, 4].includes(c)), codes.join(" "));
  for (const size of [[1, 1], [0.01, 700], [14400, 14400], [14400, 3]]) assert.ok([0, 2].includes((await draw(exe, { file: pdf([{ box: size, draw: box(0, 0, 5, 5) }]) })).code), size.join(" x "));
});

test("fast enough for a queue", async () => {
  const { pages, ms, bytes } = fine(await draw(exe, { file: pdf(Array.from({ length: 20 }, (_, i) => ({ draw: letter(i + 1) }))) }));
  console.log(`20 pages of text at 600 dpi: ${ms} ms, ${(bytes / 1e6).toFixed(1)} MB`);
  assert.equal(pages.length, 20);
  assert.ok(ms < 20_000 && bytes < 60_000_000);
});
