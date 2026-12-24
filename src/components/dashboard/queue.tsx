"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { JobAnswer } from "@/app/dashboard/actions";
import { useAwake } from "@/components/awake";
import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { Qr } from "@/components/qr";
import { asleep, type Hours } from "@/lib/hours";
import type { JobDetail, JobView } from "@/lib/jobs";
import { pace } from "@/lib/pace";
import { formatMoney } from "@/lib/price";
import { ACTIVE, isActive, PAPER, shopLabel, type Status } from "@/lib/status";
import { allowSound, chime } from "./chime";
import { JobPanel, type Undo } from "./job-panel";
import { span, summary } from "./text";
import { MessagesCard, useAwakeWish, type Push } from "./this-phone";

// How often the list asks for news: at most, during opening hours, and while the shop is asleep.
const BUSY = 12_000;
const QUIET = 30_000;
const ASLEEP = 300_000;
const SOUND = "wedesk:sound";

type Setup = { prices: boolean; hours: boolean; services: boolean };
type Props = { first: JobView[]; hours: Hours; link: string; setup: Setup; push: Push };

export function Queue({ first, hours, link, setup, push }: Props) {
  const router = useRouter();
  const openId = useSearchParams().get("job");
  const [jobs, setJobs] = useState(first);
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
    const news = res?.status === 200 ? ((await res.json().catch(() => null)) as { stamp: string; jobs: JobView[] } | null) : null;
    setNow(Date.now());
    setLost(!news && res?.status !== 204);
    if (!news) return; // 204: nothing has changed
    const list = news.jobs;
    stamp.current = news.stamp;
    stirred.current = Date.now();
    const arrived = list.filter((j) => !seen.current.has(j.id));
    arrived.forEach((j) => seen.current.add(j.id));
    setJobs(list);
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
      timer = setTimeout(ask, pace(Date.now() - stirred.current, document.hidden ? QUIET : BUSY, longest));
    }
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
  const row = (job: JobView) => <Row key={job.id} job={job} now={now} open={job.id === openId} fresh={fresh.has(job.id)} onOpen={() => open(job.id)} />;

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
        </div>

        <div className="flex-1 space-y-6 px-4 pb-6">
          {!here && <MessagesCard push={push} />}
          {!jobs.length && !here && <Empty link={link} setup={setup} />}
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
          {current ? <JobPanel key={current.id} job={current} now={now} onClose={close} onAnswer={take} /> : <p className="p-6 text-soft">Opening…</p>}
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
            {undo.text}
            <button
              type="button"
              className="btn btn-line"
              onClick={async () => {
                setUndo(null);
                await undo.run();
                open(undo.id);
              }}
            >
              <Icon name="undo" />
              Undo
            </button>
          </p>
        )}
      </div>
    </div>
  );
}

function Row({ job, now, open, fresh, onOpen }: { job: JobView; now: number | null; open: boolean; fresh: boolean; onOpen: () => void }) {
  const { title, detail } = summary(job);
  const price = job.amount ?? job.estimate;
  return (
    <li className={fresh ? "animate-arrive" : undefined}>
      <button
        type="button"
        onClick={onOpen}
        aria-current={open || undefined}
        className={`paper-${PAPER[job.status]} slip flex w-full text-left aria-[current]:outline-3 aria-[current]:outline-ink`}
      >
        <span className="stub-left digits flex w-24 shrink-0 items-center justify-center bg-(--paper) text-xl">{job.code}</span>
        <span className="stub-right min-w-0 flex-1 bg-white py-2.5 pr-3 pl-4">
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate font-semibold">{title}</span>
            <span className="figures shrink-0 text-xs text-soft">{now && span(now - new Date(job.submittedAt).getTime())}</span>
          </span>
          <span className="mt-0.5 flex items-center gap-2 text-sm text-soft">
            <span className="min-w-0 flex-1 truncate">{detail}</span>
            {job.files.some((f) => f.locked) && <Icon name="lock" className="size-4" />}
            {job.kind === "print" && job.note && <Icon name="chat" className="size-4" />}
            {price !== null && <span className="figures shrink-0 font-semibold text-ink">{formatMoney(price)}</span>}
          </span>
          {!isActive(job.status) && <span className="text-xs font-semibold">{shopLabel(job.status, job.kind)}</span>}
        </span>
      </button>
    </li>
  );
}

/** An empty list is where a new owner starts, so it shows the one thing worth doing: scan it yourself. */
function Empty({ link, setup }: { link: string; setup: Setup }) {
  const steps = [
    { done: setup.prices, href: "/dashboard/settings#prices", text: "Add your print prices" },
    { done: setup.hours, href: "/dashboard/settings#hours", text: "Add your opening hours" },
    { done: setup.services, href: "/dashboard/services", text: "Choose the services you offer" },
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
