"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { PosterSheet } from "@/components/poster-sheet";
import { boardOf } from "@/lib/look";
import css from "./landing.module.css";
import { Roll } from "./motion";
import { useYourShop } from "./your-shop";

type Stage = "scan" | "form" | "new" | "printing" | "ready" | "done";

/** `wait` is how long a picture stays while the demo plays by itself: time to read one short sentence. */
const STAGES: Record<Stage, { text: string; paper: string; next: Stage; wait: number }> = {
  scan: { text: "The customer scans the code on your counter.", paper: "white", next: "form", wait: 3400 },
  form: { text: "They choose a file and press Send. No app needed.", paper: "white", next: "new", wait: 3400 },
  new: { text: "It comes to your list with a number. You print it.", paper: "yellow", next: "printing", wait: 4000 },
  printing: { text: "Their phone turns blue. They see it is printing.", paper: "blue", next: "ready", wait: 3600 },
  ready: { text: "It turns green. They show the number and pay you.", paper: "green", next: "done", wait: 3800 },
  done: { text: "Paid and counted. The file deletes itself later.", paper: "grey", next: "scan", wait: 0 },
};
/** The step each press belongs to. */
const STEPS: [Stage, string][] = [
  ["scan", "Scan"],
  ["form", "Send"],
  ["new", "Print"],
  ["printing", "Ready"],
  ["ready", "Paid"],
];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const PHONE_SAYS: Record<Exclude<Stage, "scan" | "form">, string> = { new: "In the queue", printing: "Printing now", ready: "Ready. Come to the counter", done: "Collected. Thank you!" };

/** The whole product in five steps, made from the same parts as the real screens. It plays once, until somebody presses. */
export function Demo() {
  const [stage, setStage] = useState<Stage>("scan");
  const [playing, setPlaying] = useState(true);
  const [inView, setInView] = useState(false);
  const screens = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLButtonElement>(null);
  const { name, board, link } = useYourShop();
  const colours = boardOf(board);
  const { text, paper, next, wait } = STAGES[stage];
  const sent = stage !== "scan" && stage !== "form";
  const at = STEPS.findIndex(([s]) => s === stage); // -1 when everything is done

  useEffect(() => {
    const watch = new IntersectionObserver((seen) => setInView(seen.at(-1)!.intersectionRatio >= 0.6), { threshold: 0.6 });
    watch.observe(screens.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || !inView || !wait || still()) return;
    const timer = setTimeout(() => setStage(next), wait);
    return () => clearTimeout(timer);
  }, [playing, inView, next, wait]);

  /** Moves the focus to the button that comes next, so a keyboard can press through the whole story. */
  function follow() {
    requestAnimationFrame(() => (screens.current?.querySelector<HTMLElement>("[data-next]") ?? player.current)?.focus({ preventScroll: true }));
  }
  /** The visitor takes over. */
  function press() {
    setPlaying(false);
    setStage(next);
    follow();
  }
  function playOrPause() {
    if (stage !== "done") return setPlaying(!playing);
    setStage("scan");
    setPlaying(true);
    if (still()) follow(); // nothing plays by itself then
  }

  return (
    <div id="demo" className={`${css.demo} -scroll-mt-20`} data-run={playing && inView && wait > 0} style={{ "--wait": `${wait}ms` } as CSSProperties}>
      {/* On a phone it stays in view while the two screens pass under it. */}
      <div className="sticky top-2 z-10 mb-4 rounded-lg bg-ink px-4 py-3 text-white [&_:focus-visible]:outline-yellow md:static md:px-5">
        <ol aria-label="How it works" className="grid grid-cols-5 gap-2 max-md:text-sm md:gap-4">
          {STEPS.map(([s, label], i) => (
            <li key={s} className={`paper-${STAGES[s].paper}`}>
              <button
                type="button"
                aria-current={i === at ? "step" : undefined}
                onClick={() => {
                  setPlaying(false);
                  setStage(s);
                }}
                className="flex min-h-11 w-full flex-col gap-1.5 pt-1.5 text-left font-semibold text-white/75 hover:text-white aria-[current]:text-white"
              >
                <span className="block h-1 w-full overflow-hidden rounded-full bg-white/25">
                  {(at < 0 || i <= at) && <span className={`block h-full bg-(--paper) ${i === at ? css.fill : ""}`} />}
                </span>
                <span>
                  <span className="max-md:hidden">{i + 1} </span>
                  {label}
                </span>
              </button>
            </li>
          ))}
        </ol>
        <div className="mt-1 flex items-center gap-3 md:gap-4">
          <p className="flex min-h-12 min-w-0 flex-1 items-center text-lg max-md:text-base max-md:leading-snug" aria-hidden={!playing || undefined}>
            {text}
          </p>
          {/* Read aloud after every press, but not while the demo plays by itself. */}
          <p className="sr-only" aria-live="polite">
            {playing ? "" : text}
          </p>
          <button
            ref={player}
            type="button"
            className={`btn btn-line w-26 shrink-0 px-2 max-md:w-21 max-md:text-sm ${stage === "done" ? "" : "motion-reduce:hidden"}`}
            onClick={playOrPause}
          >
            {stage === "done" ? "Play again" : playing ? "Pause" : "Play"}
          </button>
        </div>
      </div>

      <div
        ref={screens}
        onFocus={() => setPlaying(false)} // or the button would disappear under somebody using a keyboard
        className="relative grid items-start gap-3 md:grid-cols-[19rem_minmax(0,1fr)] md:gap-8 lg:gap-14"
      >
        {stage === "new" && (
          <span className={css.fly} aria-hidden="true">
            <span>
              <Icon name="file" className="size-12 rounded-md bg-white p-2.5 shadow-[0_6px_18px_rgb(23_24_28/0.3)]" />
            </span>
          </span>
        )}

        <figure className="mx-auto w-full max-w-76">
          <div className={`paper-${paper} h-74 overflow-hidden rounded-[2.25rem] border-[10px] border-ink transition-colors duration-500 md:h-122 ${sent ? "bg-(--paper)" : "bg-counter"}`}>
            {stage === "scan" ? (
              <div className="relative flex h-full justify-center overflow-hidden bg-[#3a3d46] pt-4 [--mm:1.05px] md:pt-7 md:[--mm:1.2px]">
                <div aria-hidden="true">
                  <PosterSheet name={name} board={board} language="en" link={link} unit="var(--mm)">
                    <Finder />
                  </PosterSheet>
                </div>
                <button type="button" data-next className={`absolute bottom-3 flex min-h-11 items-center gap-2 rounded-full bg-yellow px-5 font-semibold md:bottom-6 ${css.found}`} onClick={press}>
                  <Icon name="qr" />
                  Open shop page
                </button>
              </div>
            ) : stage === "form" ? (
              <div className="flex h-full animate-arrive flex-col">
                <div className="px-4 pt-3 pb-2.5 transition-colors duration-300 md:pt-5 md:pb-4" style={{ background: colours.bg, color: colours.ink }}>
                  <p className="wide line-clamp-1 text-lg leading-tight md:line-clamp-2 md:text-xl">{name}</p>
                </div>
                <div className="flex-1 space-y-3 p-3 text-sm md:p-4">
                  <p className="flex items-center gap-2.5 rounded-md bg-white p-2.5 md:p-3">
                    <Icon name="file" />
                    <span>
                      <strong className="block">Admit card.pdf</strong>
                      <span className="text-soft">2 pages, uploaded</span>
                    </span>
                  </p>
                  <p className="px-1 md:hidden">2 copies, black and white, one side</p>
                  <div className="space-y-3 max-md:hidden">
                    <Pair chosen="Black and white" other="Colour" />
                    <Pair chosen="One side" other="Both sides" />
                    <p className="flex items-center justify-between px-1 font-semibold">
                      Copies <span className="digits text-lg">2</span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 border-t border-line bg-white p-3 md:block md:p-4">
                  <p className="shrink-0 font-bold md:mb-2 md:text-lg">About ₹8</p>
                  <button type="button" data-next className="btn min-h-12 w-full md:min-h-15 md:text-lg" onClick={press}>
                    Send
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 md:pt-8">
                <div className="slip animate-slip-out">
                  <div className="stub-top bg-white px-3 pt-3 pb-4 text-center md:pt-5 md:pb-6">
                    <p className="truncate text-sm font-semibold">{name}</p>
                    <p className="digits mt-2 text-[3.6rem] md:mt-4 md:text-[4.4rem]">
                      <Roll value="4821" />
                    </p>
                  </div>
                  <div className="stub-bottom perforated-top bg-white p-3 text-center md:p-5">
                    <p className="inline-block rounded-md bg-(--paper) px-3 py-2 leading-tight font-bold transition-colors duration-500 md:text-lg">{PHONE_SAYS[stage]}</p>
                    <p className="mt-2 text-sm text-soft md:mt-4">Admit card.pdf</p>
                    <p className="text-sm text-soft">2 × Black and white, one side</p>
                  </div>
                </div>
              </div>
            )}
          </div>
          <figcaption className="mt-1.5 text-center text-sm font-semibold md:mt-3">The customer&apos;s phone</figcaption>
        </figure>

        <figure className="min-w-0">
          <div className="flex h-74 flex-col overflow-hidden rounded-xl border-[10px] border-ink bg-counter md:h-122">
            <div className="flex items-center justify-between gap-4 px-4 py-2 transition-colors duration-300 md:px-5 md:py-3.5" style={{ background: colours.bg, color: colours.ink }}>
              <p className="wide truncate">{name}</p>
              <p className="shrink-0 text-sm font-semibold">Jobs</p>
            </div>
            <div className="flex-1 space-y-4 overflow-hidden p-3 md:p-5">
              <p className="flex h-12 items-center gap-3 rounded-md bg-white px-3 font-semibold text-soft shadow-[inset_0_0_0_1.5px_var(--color-edge)] max-md:hidden">
                <Icon name="search" />
                {stage === "ready" ? <span className="figures text-ink">4821</span> : "Type a job number"}
              </p>
              <ul data-stage={stage} className={`${css.list} space-y-2`}>
                {sent && <Slip paper={paper} code="4821" title="Admit card.pdf" detail="B&W, one side, 2 copies" price="₹8" active leaving={stage === "done"} />}
                <Slip paper="blue" code="3590" title="PAN card, new" detail="Need it today" price="₹207" />
                <Slip paper="green" code="1107" title="Marksheet.pdf + 1 more" detail="Colour, both sides" price="₹36" />
              </ul>
            </div>
            <div className="flex min-h-18 items-center justify-between gap-4 border-t border-line bg-white px-3 md:min-h-22 md:px-5">
              {!sent ? (
                <p className="text-soft">No job is open</p>
              ) : (
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <span className="digits text-2xl md:text-3xl">4821</span>
                  {stage === "done" && <span className="font-semibold">Paid ₹8, cash</span>}
                </p>
              )}
              <div className="flex gap-2">
                <Press on={stage === "new"} onClick={press}>
                  <Icon name="print" />
                  Printing
                </Press>
                <Press on={stage === "printing"} onClick={press}>
                  <Icon name="check" />
                  Ready
                </Press>
                <Press on={stage === "ready"} onClick={press}>
                  Cash ₹8
                </Press>
              </div>
            </div>
          </div>
          <figcaption className="mt-1.5 text-center text-sm font-semibold md:mt-3">Your screen at the counter</figcaption>
        </figure>
      </div>
    </div>
  );
}

/** What a phone's camera draws around a code it has found. */
function Finder() {
  return (
    <svg viewBox="0 0 100 100" fill="none" stroke="#ffd42a" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className={css.finder}>
      <path d="M3 22V9a6 6 0 0 1 6-6h13M78 3h13a6 6 0 0 1 6 6v13M97 78v13a6 6 0 0 1-6 6H78M22 97H9a6 6 0 0 1-6-6V78" />
      <path d="M8 50h84" className={css.line} />
    </svg>
  );
}

function Press({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" data-next={on || undefined} className={`btn min-h-12 ${on ? "" : "btn-line max-lg:hidden"}`} disabled={!on} onClick={onClick}>
      {children}
    </button>
  );
}

function Pair({ chosen, other }: { chosen: string; other: string }) {
  return (
    <p className="grid grid-cols-2 gap-2 text-center font-semibold">
      <span className="rounded-md bg-yellow-pale px-1 py-2.5 shadow-[inset_0_0_0_2px_var(--color-ink)]">{chosen}</span>
      <span className="rounded-md bg-white px-1 py-2.5 shadow-[inset_0_0_0_1.5px_var(--color-edge)]">{other}</span>
    </p>
  );
}

type SlipProps = { paper: string; code: string; title: string; detail: string; price: string; active?: boolean; leaving?: boolean };
function Slip({ paper, code, title, detail, price, active = false, leaving = false }: SlipProps) {
  return (
    <li aria-hidden={leaving || undefined} className={`paper-${paper} slip flex rounded-[10px] ${active ? "outline-3 outline-ink" : ""} ${leaving ? css.leaving : ""}`}>
      <span className="stub-left digits flex w-22 shrink-0 items-center justify-center bg-(--paper) text-xl transition-colors duration-500">{code}</span>
      <span className="stub-right flex min-w-0 flex-1 items-center gap-3 bg-white py-2.5 pr-3 pl-4">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{title}</span>
          <span className="block truncate text-sm text-soft">{detail}</span>
        </span>
        <span className="figures font-semibold">{price}</span>
      </span>
    </li>
  );
}
