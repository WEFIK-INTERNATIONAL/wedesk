// What keeps the help and the guides true: every button they name still has that name, every link leads somewhere, every
// message has an answer, and every database command works. If one of these fails, the text is wrong and not the test.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { MIGRATIONS } from "../src/lib/db/index.ts";
import { CHAPTERS } from "../src/lib/help.ts";
import { customerGuide, QUESTIONS } from "../src/lib/help-customer.ts";
import { dictionaries, type Locale } from "../src/lib/i18n/index.ts";
import { MAX_COPIES, MAX_FILE_BYTES, MAX_FILES, MAX_JOB_BYTES, MAX_NOTE } from "../src/lib/limits.ts";
import { AUTO, PRINT_NOTES } from "../src/lib/printer.ts";

const read = (file: string) => readFileSync(file, "utf8");
const under = (dir: string, ending: RegExp) => (readdirSync(dir, { recursive: true }) as string[]).filter((f) => ending.test(f)).map((f) => path.join(dir, f));
const pages = under("src", /\.tsx?$/).filter((f) => !/[\\/]help/.test(f));
const answers = CHAPTERS.flatMap((c) => c.groups.flatMap((g) => g.entries));
/** Every text of something, however deep it lies. */
const texts = (x: unknown): string[] => (typeof x === "string" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(texts) : []);

test("every button in the help is still called that", () => {
  // Windows marks the letter for the keyboard with a &, and JSX writes an apostrophe its own way.
  const screens = [...pages, ...under("printer/app", /\.cs$/), ...under("printer/android/app", /\.java$/)].map(read).join("\n").replaceAll("&apos;", "'").replaceAll("&", "");
  const elsewhere = ["Share", "Add to Home Screen", "Add to Home screen"]; // of iPhones and of Chrome
  for (const answer of answers)
    for (const [, name] of texts(answer).join("\n").matchAll(/\[\[(.+?)\]\]/g)) {
      const there = new RegExp(`(["'\`>}“\\n]|^)\\s*${name!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(["'\`<{”\\n]|$)`).test(screens);
      assert.ok(there || elsewhere.includes(name!), `/help#${answer.id} names a button that is not there: ${name}`);
    }
});

test("every link in the help leads somewhere, also those on the screens", () => {
  const ids = [...answers.map((a) => a.id), ...CHAPTERS.map((c) => c.id), "contact"];
  assert.equal(new Set(ids).size, ids.length, "two answers have the same address");
  for (const answer of answers)
    for (const [, to] of texts(answer).join("\n").matchAll(/\]\(([^)]+)\)/g))
      assert.ok(to!.startsWith("#") ? ids.includes(to!.slice(1)) : existsSync(`src/app${to}/page.tsx`) || existsSync(`src/app/(account)${to}/page.tsx`), `/help#${answer.id} links to ${to}`);
  for (const file of pages) for (const [, id] of read(file).matchAll(/\/help#([\w-]+)/g)) assert.ok(ids.includes(id!), `${file} links to /help#${id}`);
  for (const note of PRINT_NOTES) assert.ok(ids.includes(note), `no answer for the printing problem ${note}`);
});

test("customers read the real names of their buttons, in every language", () => {
  for (const [locale, dict] of Object.entries(dictionaries)) {
    const guide = customerGuide(locale as Locale, dict);
    assert.equal(guide.length, QUESTIONS.length);
    for (const text of texts(guide)) {
      assert.doesNotMatch(text, /[{}]/, `${locale}: an empty place in "${text}"`);
      for (const [, name] of text.matchAll(/\[\[(.+?)\]\]/g)) assert.ok(Object.values(dict).includes(name!), `${locale}: ${name}`);
    }
  }
});

// ---------------------------------------------------------------- the guides for the team

const GUIDES = ["docs/HANDBOOK.md", "SETUP.md", "printer/README.md"];
const handbook = read("docs/HANDBOOK.md");
/** The addresses that GitHub gives to the headings of a page. */
const headings = (file: string) => [...read(file).matchAll(/^#+ (.+)$/gm)].map(([, h]) => h!.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "").replace(/\s/g, "-"));

test("every link in the guides leads to a file and a heading that are there", () => {
  for (const guide of GUIDES)
    for (const [, to] of read(guide).matchAll(/\]\((?!https?:)([^)]+)\)/g)) {
      const [file, heading] = to!.split("#");
      const target = file ? path.join(path.dirname(guide), file) : guide;
      assert.ok(existsSync(target), `${guide} links to ${to}`);
      if (heading) assert.ok(headings(target).includes(heading), `${guide} links to ${to}`);
    }
});

test("the handbook knows every sentence of /api/health and every setting", () => {
  const said = ["health", "env", "wake"].flatMap((f) => [...read(`src/lib/${f}.ts`).matchAll(/return (?:\w+\.test\(why\)\) )?"([A-Z][^"]{20,})"|\? "([A-Z][^"]{20,})"/g)].map((m) => m[1] ?? m[2]!));
  assert.ok(said.length >= 10, "the sentences are written in another way now");
  for (const sentence of said) assert.ok(handbook.includes(sentence), `missing: ${sentence}`);
  for (const [, name] of read(".env.example").matchAll(/^([A-Z0-9_]+)=/gm)) assert.ok(handbook.includes(`\`${name}\``), `missing: ${name}`);
});

test("the handbook has the right limits", () => {
  const mb = (bytes: number) => bytes / 1024 / 1024;
  for (const part of [`${mb(MAX_FILE_BYTES)} MB each, ${MAX_FILES} in a job, ${mb(MAX_JOB_BYTES)} MB together`, `${MAX_COPIES}, ${MAX_NOTE} letters`, `${AUTO.pages} pages, and fewer than ${AUTO.uncollected} jobs`]) assert.ok(handbook.includes(part), part);
});

test("the database commands in the guides work", async () => {
  const db = new PGlite();
  await migrate(drizzle(db), { migrationsFolder: MIGRATIONS });
  const blocks = GUIDES.flatMap((g) => [...read(g).matchAll(/```sql\n([\s\S]+?)```/g)].map((m) => m[1]!));
  assert.ok(blocks.length >= 7);
  for (const sql of blocks) await assert.doesNotReject(db.exec(sql.replace("THE-OWNER-ID-FROM-ABOVE", "00000000-0000-0000-0000-000000000000")), sql);
  await db.close();
});
