"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { printNow, stopPrinting, type JobAnswer } from "@/app/dashboard/actions";
import { useAwake } from "@/components/awake";
import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { Qr } from "@/components/qr";
import { asleep, type Hours } from "@/lib/hours";
import type { JobDetail, JobView } from "@/lib/jobs";
import { pace } from "@/lib/pace";
import { formatMoney } from "@/lib/price";
import { isPrinting, obstacle, type PrinterView, type PrintNote } from "@/lib/printer";
import { ACTIVE, isActive, PAPER, shopLabel, type Status } from "@/lib/status";
import { allowSound, chime } from "./chime";
import { JobPanel, type Undo } from "./job-panel";
import { PrinterCard } from "./printer-card";
import { givenUp, OPEN_APP, progress, span, summary, wakeUp } from "./text";
import { MessagesCard, useAwakeWish, type Push } from "./this-phone";

// How often the list asks for news: at most, during opening hours, and while the shop is asleep.
const BUSY = 12_000;
const PRINTING = 3_000; // only while paper is on its way
const QUIET = 30_000;
const ASLEEP = 300_000;
const SOUND = "wedesk:sound";

type Setup = { prices: boolean; hours: boolean; services: boolean };
type Props = { first: JobView[]; hours: Hours; link: string; setup: Setup; push: Push; printer: PrinterView | null };
type News = { stamp: string; jobs: JobView[]; printer: PrinterView | null; unprinted: { id: string; code: string; note: PrintNote }[] };

export function Queue({ first, hours, link, setup, push, printer: known }: Props) {
  const router = useRouter();
  const openId = useSearchParams().get("job");
  const [jobs, setJobs] = useState(first);
  const [printer, setPrinter] = useState(known);
  const [unprinted, setUnprinted] = useState<News["unprinted"]>([]);
  const [read, setRead] = useState<string[]>([]); // which of those the shop has put away
  const [detail, setDetail] = useState<JobDetail | null>(null);
  const [only, setOnly] = useState<Status | null>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; jobs: JobView[] } | null>(null);
  const [lost, setLost] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [sound, setSound] = useState(true);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const seen = useRef(new Set(first.map((j) => j.id)));
  const stamp = useRef(""); // the server's fingerprint of the list on the screen
  const stirred = useRef(0); // when the list last changed or somebody last touched this page
  const paper = useRef(false); // something is printing
  const hurry = useRef(() => {}); // asks for news very soon
  const pressed = useRef(0);
  const search = useRef<HTMLInputElement>(null);
  useAwake(useAwakeWish()[0]);

  // ---------------------------------------------------------------- the open job

  const open = useCallback((id: string) => history[openId ? "replaceState" : "pushState"](null, "", `?job=${id}`), [openId]);
  const close = useCallback(() => history.replaceState(null, "", location.pathname), []);

  const load = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/queue/${id}`).catch(() => null);
      if (res?.ok) setDetail(await res.json());
      else if (res?.status === 404) close();
    },
    [close],
  );

  // Asked again on opening and on every refresh, so nobody works from an old status.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer arrives later
    if (openId) void load(openId);
  }, [openId, jobs, load]);

  // ---------------------------------------------------------------- keeping up to date

  const refresh = useCallback(async () => {
    const open = new URLSearchParams(location.search).get("job") ?? "";
    const res = await fetch(`/api/queue?stamp=${stamp.current}&open=${open}`, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (res?.status === 401) return router.replace("/login");
    const news = res?.status === 200 ? ((await res.json().catch(() => null)) as News | null) : null;
    setNow(Date.now());
    setLost(!news && res?.status !== 204);
    if (!news) return; // 204: nothing has changed
    const list = news.jobs;
    stamp.current = news.stamp;
    stirred.current = Date.now();
    const arrived = list.filter((j) => !seen.current.has(j.id));
    arrived.forEach((j) => seen.current.add(j.id));
    setJobs(list);
    setPrinter(news.printer);
    setUnprinted(news.unprinted);
    if (arrived.length) {
      setFresh(new Set(arrived.map((j) => j.id)));
      if (localStorage.getItem(SOUND) !== "off") chime();
    }
  }, [router]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let asked = Date.now();
    let here = true;
    stirred.current = asked;

    async function ask() {
      clearTimeout(timer);
      asked = Date.now();
      await refresh().catch(() => {}); // whatever went wrong, the list must not quietly stop asking
      clearTimeout(timer); // of a second question asked meanwhile
      if (!here) return; // or it would go on asking after the page was left
      const longest = asleep(hours) ? ASLEEP : QUIET;
      timer = setTimeout(ask, pace(Date.now() - stirred.current, document.hidden ? QUIET : paper.current ? PRINTING : BUSY, longest));
    }
    hurry.current = () => {
      clearTimeout(timer);
      timer = setTimeout(ask, PRINTING);
    };
    /** Somebody is at the screen again: look now, and not at the end of a long pause. */
    function stir() {
      if (document.hidden) return;
      if (navigator.userActivation?.hasBeenActive) allowSound();
      stirred.current = Date.now();
      if (Date.now() - asked > BUSY) void ask();
    }
    timer = setTimeout(ask, BUSY);
    document.addEventListener("visibilitychange", stir);
    addEventListener("pointerdown", stir);
    addEventListener("keydown", stir);
    navigator.serviceWorker?.addEventListener("message", ask); // public/sw.js was woken by a new job
    return () => {
      here = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", stir);
      removeEventListener("pointerdown", stir);
      removeEventListener("keydown", stir);
      navigator.serviceWorker?.removeEventListener("message", ask);
    };
  }, [refresh, hours]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock and this setting exist only in the browser
    setNow(Date.now());
    setSound(localStorage.getItem(SOUND) !== "off");
  }, []);

  useEffect(() => {
    paper.current = jobs.some((j) => j.files.some((f) => isPrinting(f.print?.state)));
  }, [jobs]);

  const waiting = jobs.filter((j) => j.status === "received").length;
  useEffect(() => {
    document.title = waiting ? `(${waiting}) Jobs | WeDesk` : "Jobs | WeDesk";
  }, [waiting]);

  /** Puts the server's answer on screen at once. A finished job closes itself and leaves an Undo behind. */
  const take = useCallback(
    (answer: JobAnswer, next?: Undo) => {
      if (!answer.job) return;
      const job = answer.job;
      setDetail(job);
      setJobs((list) => {
        const rest = list.filter((j) => j.id !== job.id);
        return isActive(job.status) ? [...rest, job].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)) : rest;
      });
      if (next) {
        setUndo(next);
        setQ("");
        close();
      }
    },
    [close],
  );

  /** One press in the list. The slip says at once that it is on its way, and the answer makes it true. */
  const print = useCallback(
    async (job: JobView) => {
      // The next job moves up to where this one was: the second half of a double click must not print it.
      if (Date.now() - pressed.current < 500) return;
      pressed.current = Date.now();
      const files = job.files.map((f) => ({ ...f, print: f.gone || f.print?.state === "done" ? f.print : ({ state: "waiting", note: null, at: "" } as const) }));
      setJobs((list) => list.map((j) => (j.id === job.id ? { ...j, files } : j)));
      const answer = await printNow(job.id).catch(() => null);
      if (!answer) {
        setJobs((list) => list.map((j) => (j.id === job.id ? job : j)));
        return setUndo({ id: job.id, text: `${job.code} was not sent. Check the internet connection.` });
      }
      take(answer);
      if (!answer.moved) return;
      hurry.current();
      setUndo({ id: job.id, text: `${job.code} goes to the printer`, label: "Stop", run: async () => take(await stopPrinting(job.id)) });
    },
    [take],
  );
  const stop = useCallback(async (job: JobView) => {
    const answer = await stopPrinting(job.id).catch(() => null);
    if (answer) take(answer);
    hurry.current();
  }, [take]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 12_000);
    return () => clearTimeout(timer);
  }, [undo]);

  // ---------------------------------------------------------------- finding a job

  const text = q.trim().toLowerCase();
  const matches = (j: JobView) =>
    j.code.startsWith(text) || (!/^\d+$/.test(text) && [j.serviceName, j.customerName, ...j.files.map((f) => f.name)].join(" ").toLowerCase().includes(text));
  const here = text ? jobs.filter(matches) : null;

  // The customer says "4821", the shop types 4821, the job is open. No Enter, no click.
  const exact = /^\d{4}$/.test(text) && here?.length === 1 ? here[0]!.id : null;
  useEffect(() => {
    if (!exact) return;
    open(exact);
    search.current?.select(); // so the next number can be typed straight over this one
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per finished number, not whenever `open` changes
  }, [exact]);

  useEffect(() => {
    if (text.length < 2) return;
    let stop = false;
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/queue?q=${encodeURIComponent(text)}`).catch(() => null);
      const body = res?.ok ? ((await res.json().catch(() => null)) as { jobs: JobView[] } | null) : null;
      if (stop || !body) return;
      setFound({ q: text, jobs: body.jobs });
      // The number at the counter can be newer than the list.
      if (body.jobs.some((j) => isActive(j.status) && !seen.current.has(j.id))) void refresh();
    }, 250);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [text, refresh]);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select");
      if (e.key === "Escape") {
        if (q) setQ("");
        else if (openId) close();
      } else if (!typing && /^\d$/.test(e.key)) {
        e.preventDefault();
        setQ(e.key);
        search.current?.focus();
      } else if (!typing && e.key === "/") {
        e.preventDefault();
        search.current?.focus();
      }
    }
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [q, openId, close]);

  // ---------------------------------------------------------------- the screen

  const older = text && found?.q === text ? found.jobs.filter((j) => !isActive(j.status)) : [];
  const shown = here ?? (only ? jobs.filter((j) => j.status === only) : jobs);
  const current = detail?.id === openId ? detail : (jobs.find((j) => j.id === openId) ?? null);
  const row = (job: JobView) => <Row key={job.id} job={job} now={now} printer={printer} open={job.id === openId} fresh={fresh.has(job.id)} onOpen={() => open(job.id)} onPrint={() => print(job)} onStop={() => stop(job)} />;
  const lostPaper = unprinted.filter((j) => !read.includes(j.id + j.note));

  return (
    <div className="lg:grid lg:h-dvh lg:grid-cols-[25rem_minmax(0,1fr)]">
      <section aria-label="Jobs" className="flex flex-col lg:overflow-y-auto lg:border-r lg:border-line">
        <div className="sticky top-0 z-10 space-y-3 bg-counter px-4 pt-4 pb-3 short:static">
          <h1 className="sr-only">Jobs</h1>
          <div className="flex gap-2">
            <label className="relative flex-1">
              <span className="sr-only">Find a job by its number, file or name</span>
              <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2" />
              <input
                ref={search}
                type="search"
                inputMode="numeric"
                autoComplete="off"
                className="field figures h-13 pl-10 text-lg font-semibold"
                placeholder="Type a job number"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn btn-line size-13 px-0"
              aria-label={sound ? "Turn the new-job sound off" : "Turn the new-job sound on"}
              onClick={() => {
                localStorage.setItem(SOUND, sound ? "off" : "on");
                if (!sound) chime();
                setSound(!sound);
              }}
            >
              <Icon name={sound ? "bell" : "mute"} />
            </button>
          </div>
          {!here && jobs.length > 0 && (
            <div role="group" aria-label="Show only" className="grid grid-cols-3 gap-1.5">
              {ACTIVE.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={only === s}
                  onClick={() => setOnly(only === s ? null : s)}
                  className={`paper-${PAPER[s]} flex min-h-11 items-center justify-center gap-2 rounded-md bg-(--paper) text-sm font-semibold aria-pressed:outline-3 aria-pressed:-outline-offset-3 aria-pressed:outline-ink`}
                >
                  <span className="digits text-lg">{jobs.filter((j) => j.status === s).length}</span>
                  {s === "processing" ? "Working" : shopLabel(s, "print")}
                </button>
              ))}
            </div>
          )}
          {lost && (
            <p role="status" className="flex items-center gap-2 rounded-md bg-pink-pale px-3 py-2 text-sm font-semibold">
              <Icon name="warn" />
              No connection. This list may be old.
            </p>
          )}
          {printer && !printer.online && !lost && (
            <div role="status" className="rounded-md bg-pink-pale px-3 py-2 text-sm font-semibold">
              <p className="flex gap-2">
                <Icon name="warn" className="mt-0.5 size-5" />
                {wakeUp(printer)}
              </p>
              {printer.system === "android" && (
                <a href={OPEN_APP} className="btn btn-line mt-2 hidden w-full android:inline-flex">
                  Open WeDesk Printer
                </a>
              )}
            </div>
          )}
          {lostPaper.map((j) => (
            <div key={j.id} role="alert" className="flex animate-arrive items-center gap-2 rounded-md bg-pink py-1 pr-1 pl-3 text-sm font-semibold">
              <button type="button" className="min-h-11 flex-1 text-left" onClick={() => open(j.id)}>
                <span className="digits text-base">{j.code}</span> is finished, but: {givenUp(j.note)}
              </button>
              <button type="button" className="btn btn-quiet px-3" aria-label={`Put the message about ${j.code} away`} onClick={() => setRead([...read, j.id + j.note])}>
                <Icon name="close" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex-1 space-y-6 px-4 pb-6">
          {!here && <MessagesCard push={push} />}
          {!here && !printer && jobs.some((j) => j.kind === "print") && <PrinterCard />}
          {!jobs.length && !here && <Empty link={link} setup={setup} connected={printer !== null} />}
          {ACTIVE.map((s) => {
            const group = shown.filter((j) => j.status === s);
            return (
              group.length > 0 && (
                <div key={s}>
                  <h2 className="mb-2 text-sm font-semibold text-soft">{s === "processing" ? "Working on" : shopLabel(s, "print")}</h2>
                  <ul className="space-y-2">{group.map(row)}</ul>
                </div>
              )
            );
          })}
          {only && !here && !shown.length && <p className="text-soft">Nothing here right now.</p>}
          {older.length > 0 && (
            <div>
              <h2 className="mb-2 text-sm font-semibold text-soft">Earlier jobs</h2>
              <ul className="space-y-2">{older.map(row)}</ul>
            </div>
          )}
          {here && !here.length && !older.length && (
            <p className="text-soft">{found?.q === text || text.length < 2 ? `No job matches “${q.trim()}” in the last 30 days.` : "Looking…"}</p>
          )}
        </div>
      </section>

      {openId ? (
        <section aria-label="Open job" className="fixed inset-0 z-30 overflow-y-auto overscroll-contain bg-counter pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] lg:static lg:z-auto lg:h-dvh">
          {current ? <JobPanel key={current.id} job={current} now={now} printer={printer} onClose={close} onAnswer={take} onPaper={() => hurry.current()} /> : <p className="p-6 text-soft">Opening…</p>}
        </section>
      ) : (
        <div className="hidden place-content-center p-10 text-center text-soft lg:grid">
          <p className="max-w-xs text-balance">
            {jobs.length ? "Open a job from the list, or just type its number. You do not need to click the box first." : "New jobs appear here by themselves, with a sound."}
          </p>
        </div>
      )}

      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 lg:bottom-6">
        {undo && (
          <p className="pointer-events-auto flex animate-arrive items-center gap-4 rounded-lg bg-ink py-2 pr-2 pl-5 font-semibold text-white">
            <span className={undo.run ? undefined : "py-2.5 pr-3"}>{undo.text}</span>
            {undo.run && (
              <button
                type="button"
                className="btn btn-line"
                onClick={async () => {
                  setUndo(null);
                  await undo.run!();
                  if (!undo.label) open(undo.id);
                }}
              >
                <Icon name={undo.label ? "close" : "undo"} />
                {undo.label ?? "Undo"}
              </button>
            )}
          </p>
        )}
      </div>
    </div>
  );
}

type RowProps = { job: JobView; now: number | null; printer: PrinterView | null; open: boolean; fresh: boolean; onOpen: () => void; onPrint: () => void; onStop: () => void };
function Row({ job, now, printer, open, fresh, onOpen, onPrint, onStop }: RowProps) {
  const { title, detail } = summary(job);
  const price = job.amount ?? job.estimate;
  const paper = progress(job);
  const going = paper.state === "busy" || paper.state === "trouble";
  const left = job.files.filter((f) => !f.gone);
  // One press is enough only when no file of the job needs somebody's hands.
  const ready = printer !== null && left.length > 0 && (job.status === "received" || paper.state === "failed") && isActive(job.status) && left.every((f) => !obstacle(f, printer));
  const act = going ? { icon: "close", label: "Stop", run: onStop, look: "bg-white hover:bg-counter active:bg-counter shadow-[inset_1px_0_0_var(--color-line)]" } as const : ready ? { icon: "print", label: paper.state === "failed" ? "Again" : "Print", run: onPrint, look: "bg-ink text-white hover:bg-[#34363d] active:bg-[#34363d]" } as const : null;
  return (
    <li className={`paper-${PAPER[job.status]} slip relative flex has-[[aria-current]]:outline-3 has-[[aria-current]]:outline-ink ${fresh ? "animate-arrive" : ""}`}>
      <span aria-hidden="true" className={`stub-left digits flex shrink-0 items-center justify-center bg-(--paper) text-xl ${act ? "w-24 max-[24.5rem]:w-20 max-[24.5rem]:text-lg" : "w-24"}`}>{job.code}</span>
      {/* The whole slip opens the job, with the Print button above it: a button inside a button is not allowed. */}
      <button type="button" onClick={onOpen} aria-current={open || undefined} className={`stub-right min-w-0 flex-1 bg-white py-2.5 pr-3 pl-4 text-left max-[24.5rem]:pl-3.5 after:absolute after:inset-0 after:rounded-[10px] ${act ? "rounded-r-none" : ""}`}>
        <span className="flex items-baseline gap-2">
          <span className="sr-only">{job.code}</span>
          <span className="min-w-0 flex-1 truncate font-semibold">{title}</span>
          <span className="figures shrink-0 text-xs text-soft">{now && span(now - new Date(job.submittedAt).getTime()).replace("just ", "")}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-2 text-sm text-soft">
          {going || paper.state === "failed" ? (
            <span className={`flex min-w-0 flex-1 items-center gap-1.5 font-semibold text-ink ${going && paper.state !== "trouble" ? "" : "-ml-1.5 rounded-sm bg-pink-pale px-1.5"}`}>
              <Icon name={paper.state === "busy" ? "print" : "warn"} className={`size-4 ${paper.state === "busy" ? "animate-wait" : ""}`} />
              <span className="truncate">{paper.state === "failed" ? "Not printed" : paper.title}</span>
            </span>
          ) : (
            <span className="min-w-0 flex-1 truncate">{detail}</span>
          )}
          {job.files.some((f) => f.locked) && <Icon name="lock" className="size-4" />}
          {job.kind === "print" && job.note && <Icon name="chat" className="size-4" />}
          {price !== null && !going && <span className="figures shrink-0 font-semibold text-ink">{formatMoney(price)}</span>}
        </span>
        {!isActive(job.status) && <span className="text-xs font-semibold">{shopLabel(job.status, job.kind)}</span>}
      </button>
      {act && (
        <button type="button" aria-label={`${act.label === "Again" ? "Print again" : act.label} ${job.code}`} onClick={(e) => e.detail < 2 && act.run()} className={`relative flex w-16 shrink-0 flex-col max-[24.5rem]:w-14 items-center justify-center gap-0.5 rounded-r-[10px] text-xs font-semibold transition-colors ${act.look}`}>
          <Icon name={act.icon} className="size-6" />
          {act.label}
        </button>
      )}
    </li>
  );
}

/** An empty list is where a new owner starts, so it shows the one thing worth doing: scan it yourself. */
function Empty({ link, setup, connected }: { link: string; setup: Setup; connected: boolean }) {
  const steps = [
    { done: setup.prices, href: "/dashboard/settings#prices", text: "Add your print prices" },
    { done: setup.hours, href: "/dashboard/settings#hours", text: "Add your opening hours" },
    { done: setup.services, href: "/dashboard/services", text: "Choose the services you offer" },
    { done: connected, href: "/dashboard/printer", text: "Connect your printer" },
    { done: false, href: "/dashboard/qr", text: "Print the QR poster" },
  ];
  return (
    <div className="slip mt-2">
      <div className="stub-top bg-white p-5 pb-6 text-center">
        <p className="text-lg font-bold">No jobs waiting</p>
        <p className="mt-1 text-sm text-soft">
          <span className="pointer-coarse:hidden">Scan this with your phone and send yourself a test file.</span>
          {/* Nobody can scan a code with the phone that shows it. */}
          <span className="hidden pointer-coarse:inline">Try it as a customer: open your page and send yourself a test file.</span>
        </p>
        <Qr value={link} label={`QR code for ${link}`} className="mx-auto mt-3 w-44 pointer-coarse:hidden" />
        <a href={link} target="_blank" className="btn mt-3 hidden pointer-coarse:inline-flex">
          <Icon name="out" />
          Open my shop page
        </a>
      </div>
      <div className="stub-bottom perforated-top bg-white p-5">
        <ul className="space-y-1">
          {steps.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className={`flex min-h-11 items-center gap-3 ${s.done ? "text-soft line-through" : "font-semibold"}`}>
                <span className={`grid size-6 place-content-center rounded-full border-2 ${s.done ? "border-[#0b6b3a] bg-[#0b6b3a] text-white" : "border-edge"}`}>
                  {s.done && <Icon name="check" className="size-4" />}
                </span>
                {s.text}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
