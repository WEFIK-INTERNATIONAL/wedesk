import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { fetchFile, forgetFile } from "../src/components/dashboard/print-file.ts";
import { cleanName, contentDisposition, downloadName, sniff } from "../src/lib/files.ts";
import { asleep, clock, istDate, istDayRange, nextOpening, openState, resting, type Hours } from "../src/lib/hours.ts";
import { dictionaries, fill, pickLocale } from "../src/lib/i18n/index.ts";
import { BOARDS } from "../src/lib/look.ts";
import { pace } from "../src/lib/pace.ts";
import { inspectPdf } from "../src/lib/pdf.ts";
import { estimate, estimateAll, formatMoney, NO_RATES, pagesInRange, parseMoney, parseRange } from "../src/lib/price.ts";
import { slugify } from "../src/lib/slug.ts";
import { hoursForm, parsePhone, registerForm, serviceForm } from "../src/lib/validate.ts";

const bytes = (s: string) => Uint8Array.from(Buffer.from(s, "latin1"));

test("sniff trusts bytes, not names", () => {
  assert.equal(sniff(bytes("%PDF-1.7\n")), "pdf");
  assert.equal(sniff(bytes("junk before\n%PDF-1.4")), "pdf");
  assert.equal(sniff(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)), "jpg");
  assert.equal(sniff(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)), "png");
  assert.equal(sniff(bytes("MZ\x90\0 this is an exe")), null);
  assert.equal(sniff(bytes("<svg onload=alert(1)>")), null);
  assert.equal(sniff(new Uint8Array()), null);
});

test("file names are safe but keep their script", () => {
  assert.equal(cleanName("../../etc/passwd"), "..-..-etc-passwd");
  assert.equal(cleanName("a\r\nSet-Cookie: x.pdf"), "aSet-Cookie: x.pdf");
  assert.equal(cleanName("invoice\u202Efdp.exe"), "invoicefdp.exe");
  assert.equal(cleanName("  "), "file");
  assert.equal(cleanName("আধার কার্ড.pdf"), "আধার কার্ড.pdf".normalize("NFC"));
  assert.equal([...cleanName("x".repeat(300) + ".pdf")].length, 100);
  assert.match(cleanName("x".repeat(300) + ".pdf"), /x\.pdf$/);
  assert.equal(downloadName("4821", 1, 'Admit "card".PDF', "pdf"), "4821-1-Admit card.pdf");
  assert.equal(downloadName("4821", 2, "virus.exe", "jpg"), "4821-2-virus.exe.jpg");
  assert.equal(downloadName("4821", 3, ".pdf", "pdf"), "4821-3-file.pdf");
  const header = contentDisposition("attachment", 'मार्कशीट"x".pdf');
  assert.ok(/^[\x20-\x7e]*$/.test(header), "header must be plain ASCII");
  assert.equal(header.split('"').length, 3, "quotes inside the name must not end the header value");
});

test("money", () => {
  assert.equal(formatMoney(2400), "₹24");
  assert.equal(formatMoney(150), "₹1.50");
  assert.equal(formatMoney(12345600), "₹1,23,456");
  assert.equal(parseMoney("₹1,200.50"), 120050);
  assert.equal(parseMoney("24"), 2400);
  assert.equal(parseMoney("0"), 0);
  for (const bad of ["", "-5", "abc", "1.234", "99999999", "1e3"]) assert.equal(parseMoney(bad), null, bad);
});

test("page ranges the way people type them", () => {
  assert.equal(parseRange("1-3, 5"), "1-3, 5");
  assert.equal(parseRange("1 to 3 & 5"), "1-3, 5");
  assert.equal(parseRange("1–3,5,"), "1-3, 5");
  assert.equal(parseRange("2 4 6"), "2, 4, 6");
  assert.equal(parseRange("7-7"), "7");
  for (const bad of ["", "all", "3-1", "0-2", "1--3", "1-2-3", "'; drop"]) assert.equal(parseRange(bad), null, bad);
  assert.equal(pagesInRange("1-3, 2-5", null), 5);
  assert.equal(pagesInRange("1-9999", 4), 4);
  assert.equal(pagesInRange("8-9", 4), 0);
});

test("price estimate", () => {
  const rates = { bw: { single: 200, double: 300 }, color: { single: 1000, double: null } };
  const f = { pages: 5, range: null, copies: 2, color: false, duplex: false };
  assert.equal(estimate(rates, f), 5 * 200 * 2);
  assert.equal(estimate(rates, { ...f, duplex: true }), (2 * 300 + 200) * 2, "odd last page is single");
  assert.equal(estimate(rates, { ...f, color: true, duplex: true }), 5 * 1000 * 2, "no both-sides price: per page");
  assert.equal(estimate(rates, { ...f, range: "1-2" }), 2 * 200 * 2);
  assert.equal(estimate(rates, { ...f, pages: null }), null);
  assert.equal(estimate(rates, { ...f, pages: null, range: "1-2" }), 800);
  assert.equal(estimate(NO_RATES, f), null);
  assert.equal(estimateAll(rates, [f, { ...f, pages: null }]), null, "never show a partial total");
  assert.equal(estimateAll(rates, []), null);
});

test("opening hours follow Indian time", () => {
  const day = { open: "09:00", close: "21:00" };
  const hours: Hours = [day, day, day, day, day, day, null]; // closed on Sunday
  const at = (s: string) => new Date(`${s}+05:30`);
  assert.deepEqual(openState(hours, at("2026-12-23T10:00:00")), { state: "open", until: "21:00" });
  assert.deepEqual(openState(hours, at("2026-12-23T07:00:00")), { state: "closed", days: 0, at: "09:00", weekday: 2 });
  assert.deepEqual(openState(hours, at("2026-12-26T21:00:00")), { state: "closed", days: 2, at: "09:00", weekday: 0 });
  assert.equal(nextOpening(hours, at("2026-12-26T22:00:00")).toISOString(), at("2026-12-28T09:00:00").toISOString());
  const now = at("2026-12-23T10:00:00");
  assert.equal(nextOpening(hours, now), now);
  assert.equal(nextOpening([], now), now);
  assert.deepEqual(openState([null, null, null, null, null, null, null], now), { state: "closed", days: null, at: null, weekday: null });
  // 00:30 in India is still the previous day in UTC.
  assert.equal(istDate(at("2026-12-24T00:30:00")), "2026-12-24");
  assert.equal(istDayRange("2026-12-24")?.from.toISOString(), "2026-12-23T18:30:00.000Z");
  assert.equal(istDayRange("2026-02-30"), null);
  assert.equal(istDayRange("'; --"), null);
  assert.equal(clock("21:05"), "9:05 pm");
  assert.equal(clock("00:00"), "12:00 am");
});

test("pages ask less often the longer nothing happens", () => {
  const minutes = (n: number) => n * 60_000;
  const wait = (quiet: number) => pace(quiet, 12_000, 30_000);
  assert.deepEqual([0, 5, 10, 60, 600].map((m) => wait(minutes(m))), [12_000, 12_000, 20_000, 30_000, 30_000]);
  assert.equal(pace(-5000, 12_000, 30_000), 12_000, "a clock that was set back does not make it hurry");
});

test("a shop sleeps outside its hours, or at night when it has not set any", () => {
  const day = { open: "09:00", close: "21:00" };
  const at = (s: string) => new Date(`2026-12-23T${s}:00+05:30`);
  const week: Hours = [day, day, day, day, day, day, null];
  assert.deepEqual([asleep(week, at("08:59")), asleep(week, at("09:00")), asleep(week, at("21:00"))], [true, false, true]);
  assert.deepEqual([asleep([], at("06:59")), asleep([], at("07:00")), asleep([], at("22:59")), asleep([], at("23:00"))], [true, false, false, true]);
  assert.deepEqual([resting(week, at("07:59")), resting(week, at("08:00")), resting(week, at("21:59")), resting(week, at("22:00"))], [true, false, false, true], "the printing program is awake an hour earlier and stays an hour longer");
  assert.ok(!resting(Array(7).fill({ open: "00:00", close: "23:59" }), at("23:59")), "one minute at midnight is no night");
});

test("a download that fails late does not throw away the newer one", async () => {
  const real = globalThis.fetch;
  const answers: ((r: Response) => void)[] = [];
  globalThis.fetch = () => new Promise((resolve) => answers.push(resolve));
  try {
    const old = fetchFile("x");
    forgetFile("x"); // the job was closed and opened again
    const newer = fetchFile("x");
    answers[0]!(new Response("This file has been deleted.", { status: 410 }));
    await assert.rejects(old, /deleted/);
    await new Promise((r) => setImmediate(r));
    assert.equal(fetchFile("x"), newer);
    assert.equal(answers.length, 2, "nothing is downloaded a third time");
  } finally {
    globalThis.fetch = real;
    forgetFile("x");
  }
});

test("PDF page count: plain, compressed and locked files", async () => {
  const plain = "%PDF-1.4\n1 0 obj<</Kids[3 0 R 4 0 R]/Resources<</Font<<>>>>/Type /Pages/Count 7>>endobj\n9 0 obj<</Type/Pages/Parent 1 0 R/Count 3>>endobj";
  assert.deepEqual(await inspectPdf(bytes(plain)), { pages: 7, locked: false });

  const packed = deflateSync(bytes("1 0 2 40 <</Type/Catalog/Pages 2 0 R>> <</Type/Pages/Count 12/Kids[3 0 R]>>")).toString("latin1");
  const modern = `%PDF-1.5\n5 0 obj<</Type/ObjStm/N 2/First 9/Filter/FlateDecode/Length ${packed.length}>>stream\r\n${packed}\r\nendstream endobj`;
  assert.deepEqual(await inspectPdf(bytes(modern)), { pages: 12, locked: false });

  const leavesOnly = "%PDF-1.4\n<</Type/Page/Parent 1 0 R>> <</Type /Page>>";
  assert.equal((await inspectPdf(bytes(leavesOnly))).pages, 2);

  assert.equal((await inspectPdf(bytes("%PDF-1.6 trailer<</Encrypt 9 0 R>>"))).locked, true);
  assert.deepEqual(await inspectPdf(bytes("%PDF-1.4 nothing useful")), { pages: null, locked: false });
});

test("every signboard colour is readable", () => {
  const luminance = (hex: string) => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const [name, { bg, ink }] of Object.entries(BOARDS)) {
    const [hi = 0, lo = 0] = [luminance(bg), luminance(ink)].sort((a, b) => b - a);
    assert.ok((hi + 0.05) / (lo + 0.05) >= 4.5, `${name} is too faint`);
  }
});

test("form input is cleaned or refused", () => {
  assert.equal(parsePhone("98765 43210"), "+919876543210");
  assert.equal(parsePhone("+91-98765-43210"), "+919876543210");
  assert.equal(parsePhone("03216 222333"), "+913216222333");
  assert.equal(parsePhone("12345"), null);
  assert.equal(slugify("  My Print Shop & Online Centre!  "), "my-print-shop-online-centre");
  assert.equal(slugify("शर्मा ज़ेरॉक्स"), "");

  const who = { shopName: "My Shop", slug: "My-Shop", email: " Owner@Example.COM ", password: "longenough" };
  assert.deepEqual(registerForm.parse(who), { ...who, slug: "my-shop", email: "owner@example.com" });
  for (const slug of ["ab", "a--b", "-ab", "a_b", "a/b", "../x"]) assert.equal(registerForm.safeParse({ ...who, slug }).success, false, slug);

  const service = { name: "PAN card", category: "", about: "", documents: " Aadhaar \n\nPhoto ", govtFee: "107", shopFee: "", feeFrom: false, duration: "", officialUrl: "" };
  const parsed = serviceForm.parse(service);
  assert.deepEqual([parsed.documents, parsed.govtFee, parsed.shopFee], [["Aadhaar", "Photo"], 10700, null]);
  for (const officialUrl of ["javascript:alert(1)", "http://example.com", "example.com"]) {
    assert.equal(serviceForm.safeParse({ ...service, officialUrl }).success, false, officialUrl);
  }
  const week = (h: unknown) => hoursForm.safeParse(Array(7).fill(h)).success;
  assert.deepEqual([week(null), week({ open: "09:00", close: "21:00" }), week({ open: "21:00", close: "09:00" }), week({ open: "9", close: "21:00" })], [true, true, false, false]);
});

test("languages: same blanks everywhere, sensible first choice", () => {
  const blanks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [locale, dict] of Object.entries(dictionaries)) {
    for (const [key, english] of Object.entries(dictionaries.en)) {
      const text = dict[key as keyof typeof dict];
      assert.ok(text.trim(), `${locale}.${key} is empty`);
      assert.equal(blanks(text), blanks(english), `${locale}.${key}`);
    }
  }
  assert.equal(pickLocale("bn", "hi-IN,hi;q=0.9", "en"), "bn");
  assert.equal(pickLocale(undefined, "hi-IN,en;q=0.9", "bn"), "hi");
  assert.equal(pickLocale(undefined, "en-IN,en;q=0.9", "bn"), "bn");
  assert.equal(pickLocale("toString", "constructor", "__proto__"), "en");
  assert.equal(fill("{shop} is {code}", { shop: "A {code} B", code: 4821 }), "A {code} B is 4821");
});
