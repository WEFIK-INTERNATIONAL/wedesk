# One-click printing: implementation plan

> **For agentic workers:** steps use checkbox (`- [x]`) syntax for tracking. Each task names its files and what neighbours rely on.

**Goal:** One click in WeDesk prints a whole job on the shop's own printers, with the customer's settings.

**Architecture:** The dashboard marks files as "waiting" in Postgres. A small Windows program asks our server for work with its own key, draws pages with PDFium in a separate process, prints them through Windows and reports back. An empty Supabase Realtime message wakes it at once.

**Tech stack:** Next.js 16, Drizzle, Postgres or PGlite, `node --test`. C# for .NET Framework 4.8, WinForms, GDI, PDFium (pinned, hash checked). GitHub Actions on Windows.

**Spec:** `docs/superpowers/specs/2026-12-30-one-click-printing-design.md`

## Global constraints

- Windows 10 and 11, no administrator rights, one exe, nothing else to install.
- No paid service. One new optional setting: `SUPABASE_PUBLISHABLE_KEY`. Everything works without it, only slower.
- Without a connected computer the dashboard behaves exactly as before.
- Printing is never repeated without a new press. Never print a page with parts missing without saying so.
- Automatic printing: off at first. Only while the shop is open, no note, no password, page count known, 20 pages at most, and not while 15 printed jobs are still waiting for their customers.
- The page count comes from the customer's phone and may be a lie. The program checks it before anything is printed.
- A press older than 10 minutes is not printed any more. Trouble at the printer is given up after 10 minutes.
- Phones first: 320, 360, 390 pixels. Buttons at least 44 pixels. Plain short English. No invented shop or person names.
- The repository is public: no keys, no project id, no customer data in code, tests or logs.
- Next.js: read `node_modules/next/dist/docs/` before using an API that is not already used in this repository.

## Review focus

1. A printer called `\\FRONT\HP LaserJet (Copy 1)` or with Hindi letters: chosen, stored and matched exactly (Task 1, Task 7).
2. A PDF with pages of different sizes, lying on the side, or with its own rotation: every page is fitted for itself (Task 5).
3. The computer was off or asleep when somebody pressed Print: nothing comes out by surprise later (Task 1).
4. The accept page opens in a browser where nobody is logged in: log in, then land on the accept page again (Task 3).
5. The customer deletes the files, or the job is cancelled, between the press and the printer: nothing is printed (Task 1).

## The contract between site and program

`POST /api/printer/hello`, no key. Body `{ name, version, printers: Printer[] }`. Answer `{ key, code, page }`; `page` is the address to open in the browser (`/connect/CODE`, which leads through the login when needed). 429 when asked too often.

`POST /api/printer`, header `Authorization: Bearer KEY`:

```ts
type Ask = {
  version: string;
  printers?: Printer[];      // at the start and when they change
  fresh?: true;              // first question since the program started
  listening: boolean;        // the Realtime channel is joined
  ready: boolean;            // may be given work now
  holding?: string[];        // every file (or "test") it has and has not reported as over. What the site believes it prints and is not here is given again
  reports: { file: string; state: "printing" | "done" | "failed"; note: PrintNote | null; pages?: number }[]; // file is an id or "test", pages is the true count
};
type Answer = {
  shop: string | null;       // null until the owner has accepted
  next: number;              // seconds until the next question
  stop: string[];            // files to stop
  work: Work | null;
  listen: { url: string; topic: string } | null;
  version: string;           // of the program on the site
};
type Work = {
  file: string; type: "pdf" | "jpg" | "png" | "test"; printer: string;
  color: boolean; duplex: boolean; copies: number; range: string | null;
  pages: number | null;      // what the shop was shown. A file with more pages is not printed but reported ("pages")
  title: string;             // for the Windows print queue, no names of people or files
  slip: { code: string; text: string } | null; // print this page first
};
```

401 means the key is no longer valid: forget it and offer to connect again. `GET /api/printer/files/ID` with the same key gives the bytes of a file in state "printing", 410 otherwise. `DELETE /api/printer` ends the key.

Realtime: join `topic` with `{"config":{"broadcast":{"ack":false,"self":false},"presence":{"enabled":false},"private":false}}` in protocol 1.0.0, heartbeat every 25 seconds, ask our server on every `broadcast`.

---

### Task 1: Rules, tables and the print queue

**Files:** create `src/lib/printer.ts` (shared with the browser), `src/lib/computers.ts`, `src/lib/printing.ts`, `src/lib/wake.ts`, `drizzle/0003_*.sql`, `tests/printing.test.ts`. Change `src/lib/db/schema.ts`, `src/lib/jobs.ts`, `src/lib/cleanup.ts`, `src/lib/env.ts`, `src/lib/health.ts`, `src/lib/validate.ts`.

**Produces:**

```ts
// printer.ts
type Printer = { name: string; color: boolean; duplex: boolean };
type PrintState = "waiting" | "printing" | "stopping" | "done" | "failed";
type PrintNote = "paper" | "offline" | "jam" | "door" | "attention" | "stopped" | "restarted" | "late" | "no_printer" | "one_side" | "locked" | "pages" | "broken" | "error";
type PrinterView = { name: string; online: boolean; bw: Printer | null; color: Printer | null };
obstacle(file: { locked: boolean; color: boolean; duplex: boolean }, to: PrinterView): "locked" | "no_bw" | "no_color" | "one_side" | null;
PROGRAM = { version: string; file: "/WeDesk-Printer.exe" };
// computers.ts
introduce(i): Promise<{ key; code }>; findRequest(code); acceptComputer(shopId, code): Promise<boolean>; refuseComputer(code);
getComputer(shopId); saveComputer(shopId, patch); removeComputer(shopId); readComputer(key); printerView(computer, hours);
// printing.ts
printJob(shop, jobId, fileId?): Promise<boolean>; stopJob(shopId, jobId); printTest(shopId, which); printByItself(shopId, token); work(computer, shop, ask): Promise<Answer>;
// jobs.ts: every file of a JobView has print: { state: PrintState; note: PrintNote | null; at: string } | null
```

- [x] Write `tests/printing.test.ts`, one test for each line: accepting (code works once, expires after 15 minutes, a second computer replaces the first and ends its key, printers are chosen sensibly, a fax is never the first choice); printing in the order of the presses; a double click prints once; a second press prints only what is not done yet, and everything again when all is done; obstacles are refused on the server too; all done makes the job ready, by itself only from "processing"; trouble is shown and passes; stop before and during; restart marks, never repeats; late presses are dropped; deleted files and cancelled jobs are not handed out; another shop's files cannot be read, reported or stopped; automatic printing with each of its conditions; names with backslashes and Hindi letters survive.
- [x] See them fail, write the code, see them pass, run all tests, lint and types.
- [x] Commit.

### Task 2: Routes and waking

**Files:** create `src/app/api/printer/route.ts`, `src/app/api/printer/hello/route.ts`, `src/app/api/printer/files/[id]/route.ts`. Change `src/app/api/queue/route.ts` (answer gets `printer: PrinterView | null`, also part of the stamp), `src/app/api/s/[slug]/jobs/route.ts` (automatic printing after the answer), `src/app/dashboard/actions.ts` (`printNow(jobId, fileId?)`, `stopPrinting(jobId)`, both return `JobAnswer`; cancelling also stops).

- [x] Test against a running server with `curl`: hello, accept, work, bytes, reports, wrong key 401, other shop 410.
- [x] A secret Supabase key in `SUPABASE_PUBLISHABLE_KEY` is never handed out, and `/api/health` says so.
- [x] Commit.

### Task 3: Printer page: install and accept

**Files:** create `src/app/dashboard/printer/page.tsx`, `src/app/dashboard/printer/actions.ts`, `src/components/dashboard/printer-page.tsx`, `src/components/dashboard/printer-card.tsx`. Change `src/components/dashboard/settings.tsx`, the login page, form and action (come back to `/dashboard/printer?code=...`, nowhere else), `src/app/dashboard/page.tsx`.

- [x] States: nothing connected (download, steps, what Windows will say, field for the code), request (name, code, printers, Accept, Refuse, "replaces ..."), expired request, connected (choose printers with what they can do, two switches, test page, disconnect), not answering since.
- [x] Card on the job list: once per device, "Not now" is remembered, not together with the messages card.
- [x] Look at it at 320, 360, 390 and 1280 pixels and in WebKit.
- [x] Commit.

### Task 4: Print button in the list and in the job

**Files:** change `src/components/dashboard/queue.tsx`, `src/components/dashboard/job-panel.tsx`, `src/components/dashboard/text.ts`.

- [x] List: a Print button beside every new or failed job that can go to the printer; states "In line", "Printing", trouble, "Not printed"; after a press a note with Stop.
- [x] Job: one big Print for the whole job, Print for one file, Stop, reason in words, and the print window for what the program cannot do.
- [x] Without a computer nothing changes: compare with screenshots from before.
- [x] Commit.

### Task 5: Drawing pages (`printer/render/`)

**Produces:** `render.exe`, x86. Reads a header line of JSON and the file's bytes from standard input, writes pages to standard output. Protocol in `printer/Pages.cs`, shared by both programs.

- [x] Fit to the printable area, centred, turned by 90 degrees when it lies on its side; `PrintScaling None` keeps the true size; photos keep 8 mm to the edge, follow their EXIF turn and are not blown up beyond 96 dots per inch.
- [x] Forms and annotations are drawn (`FORM_*`, `FPDF_ANNOT`, `FPDF_FFLDraw`), JavaScript is not in the build.
- [x] Low integrity before the first byte of a stranger's file is read. Exit codes: 0 fine, 2 cannot be opened, 3 password, 4 no such pages.
- [x] Commit.

### Task 6: The program (`printer/`)

- [x] Install after asking, start with Windows, one instance, remove, update itself.
- [x] Connect: hello, open the browser, show the code, wait for Accept. Later: ask for work, listen, print, follow the Windows print job, report. Lost internet: keep reports and send them later.
- [x] Copies by the driver when it says it can, otherwise by us, each on a new sheet.
- [x] Commit.

### Task 7: Tests on Windows

**Files:** create `.github/workflows/printer.yml`, `printer/test/`.

- [x] Build, then run the real site with its built-in database on the Windows computer, connect the real program, send jobs as a customer, press Print, and compare what the pretend printers received.
- [x] Pictures of the program's window at 100 and 150 percent.
- [x] Install, start again, update and remove leave nothing behind.

### Task 8: Words

**Files:** change `src/app/page.tsx`, `src/components/landing/*`, `src/app/privacy/page.tsx`, `SETUP.md`, `.env.example`. Create `printer/README.md`.

- [x] Every sentence on the site is true again: "Does it print by itself?", "What do I need?", privacy.

### Task 9: Together

- [x] Put the tested exe into `public/`, test that it belongs to the source, full test run, review by fresh eyes, push, look at the live site.

Done on 30 December 2026. What the plan did not foresee: an Android app for shops without a computer, `printer/android/`, built the same way and tested on emulated Android 8 and 15. It goes to `public/` as soon as it has its signature. Open are a real printer and a real phone.
