"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { boardOf } from "@/lib/look";
import { useYourShop } from "./your-shop";

type Stage = "form" | "new" | "printing" | "ready" | "done";

const GUIDE: Record<Stage, { who: string; text: string; press: string; next: Stage }> = {
  form: { who: "You are the customer.", text: "Your file is on the phone. Press Send.", press: "Send", next: "new" },
  new: { who: "Now you are the shop.", text: "The job is in your list, with copies and colour on it. Press Printing.", press: "Printing", next: "printing" },
  printing: { who: "Look at the phone.", text: "It turned blue. The customer knows without asking you. Press Ready.", press: "Ready", next: "ready" },
  ready: { who: "The phone is green.", text: "The customer comes to the counter and shows 4821. Take the money.", press: "Cash ₹8", next: "done" },
  done: { who: "Finished.", text: "The payment is in your day's total and the file deletes itself.", press: "Start again", next: "form" },
};
const PAPER: Record<Stage, string> = { form: "white", new: "yellow", printing: "blue", ready: "green", done: "grey" };
const PHONE_SAYS: Record<Exclude<Stage, "form">, string> = { new: "In the queue", printing: "Printing now", ready: "Ready. Come to the counter", done: "Collected. Thank you!" };

/** The whole product in four presses, made from the same parts as the real screens. */
export function Demo() {
  const [stage, setStage] = useState<Stage>("form");
  const { name, board } = useYourShop();
  const colours = boardOf(board);
  const guide = GUIDE[stage];

  return (
    <div id="demo" className="scroll-mt-6">
      {/* On a phone the two screens are a scroll apart, so the bar stays in view and carries the next button. */}
      <div className="sticky top-2 z-10 mb-6 flex min-h-20 flex-wrap items-center gap-x-5 gap-y-3 rounded-lg bg-ink px-5 py-4 text-white md:static">
        <p className="min-w-0 flex-1 basis-60 text-lg max-md:text-base" aria-live="polite">
          <strong>{guide.who}</strong> {guide.text}
        </p>
        <button type="button" className={`btn btn-line ${stage === "done" ? "" : "md:hidden"}`} onClick={() => setStage(guide.next)}>
          {stage === "done" && <Icon name="undo" />}
          {guide.press}
        </button>
      </div>

      <div className="grid items-start gap-8 md:grid-cols-[19rem_minmax(0,1fr)] lg:gap-14">
        <figure className="mx-auto w-full max-w-76">
          <div className={`paper-${PAPER[stage]} h-138 overflow-hidden rounded-[2.25rem] border-[10px] border-ink transition-colors duration-500 ${stage === "form" ? "bg-counter" : "bg-(--paper)"}`}>
            {stage === "form" ? (
              <div className="flex h-full flex-col">
                <div className="px-4 pt-5 pb-4 transition-colors duration-300" style={{ background: colours.bg, color: colours.ink }}>
                  <p className="wide line-clamp-2 text-xl leading-tight">{name}</p>
                </div>
                <div className="flex-1 space-y-3 p-4 text-sm">
                  <p className="flex items-center gap-2.5 rounded-md bg-white p-3">
                    <Icon name="file" />
                    <span>
                      <strong className="block">Admit card.pdf</strong>
                      <span className="text-soft">2 pages, uploaded</span>
                    </span>
                  </p>
                  <Pair chosen="Black and white" other="Colour" />
                  <Pair chosen="One side" other="Both sides" />
                  <p className="flex items-center justify-between px-1 font-semibold">
                    Copies <span className="digits text-lg">2</span>
                  </p>
                </div>
                <div className="border-t border-line bg-white p-4">
                  <p className="mb-2 text-lg font-bold">About ₹8</p>
                  <button type="button" className="btn btn-big w-full" onClick={() => setStage("new")}>
                    Send
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 pt-8">
                <div className="slip animate-slip-out">
                  <div className="stub-top bg-white px-3 pt-5 pb-6 text-center">
                    <p className="truncate text-sm font-semibold">{name}</p>
                    <p className="digits mt-4 text-[4.4rem]">4821</p>
                  </div>
                  <div className="stub-bottom perforated-top bg-white p-5 text-center">
                    <p className="inline-block rounded-md bg-(--paper) px-3 py-2 text-lg leading-tight font-bold transition-colors duration-500">{PHONE_SAYS[stage]}</p>
                    <p className="mt-4 text-sm text-soft">Admit card.pdf</p>
                    <p className="text-sm text-soft">2 × Black and white, one side</p>
                  </div>
                </div>
              </div>
            )}
          </div>
          <figcaption className="mt-3 text-center text-sm font-semibold">The customer&apos;s phone</figcaption>
        </figure>

        <figure className="min-w-0">
          <div className="flex flex-col overflow-hidden rounded-xl border-[10px] border-ink bg-counter md:h-138">
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors duration-300" style={{ background: colours.bg, color: colours.ink }}>
              <p className="wide truncate">{name}</p>
              <p className="shrink-0 text-sm font-semibold">Jobs</p>
            </div>
            <div className="flex-1 space-y-4 p-4 sm:p-5">
              <p className="flex h-12 items-center gap-3 rounded-md bg-white px-3 font-semibold text-soft shadow-[inset_0_0_0_1.5px_var(--color-edge)]">
                <Icon name="search" />
                {stage === "ready" ? <span className="figures text-ink">4821</span> : "Type a job number"}
              </p>
              <ul className="space-y-2">
                {stage !== "form" && stage !== "done" && <Slip paper={PAPER[stage]} code="4821" title="Admit card.pdf" detail="B&W, one side, 2 copies" price="₹8" active />}
                <Slip paper="blue" code="3590" title="PAN card, new" detail="Asha" price="₹207" />
                <Slip paper="green" code="1107" title="Marksheet.pdf + 1 more" detail="Colour, both sides" price="₹36" />
              </ul>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line bg-white p-4 sm:p-5">
              {stage === "form" ? (
                <p className="text-soft">No job is open</p>
              ) : (
                <p className="flex items-baseline gap-3">
                  <span className="digits text-3xl">4821</span>
                  {stage === "done" && <span className="font-semibold">Paid ₹8, cash</span>}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Press on={stage === "new"} onClick={() => setStage("printing")}>
                  <Icon name="print" />
                  Printing
                </Press>
                <Press on={stage === "printing"} onClick={() => setStage("ready")}>
                  <Icon name="check" />
                  Ready
                </Press>
                <Press on={stage === "ready"} onClick={() => setStage("done")}>
                  Cash ₹8
                </Press>
              </div>
            </div>
          </div>
          <figcaption className="mt-3 text-center text-sm font-semibold">Your screen at the counter</figcaption>
        </figure>
      </div>
    </div>
  );
}

function Press({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`btn min-h-12 ${on ? "" : "btn-line"}`} disabled={!on} onClick={onClick}>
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

type SlipProps = { paper: string; code: string; title: string; detail: string; price: string; active?: boolean };
function Slip({ paper, code, title, detail, price, active = false }: SlipProps) {
  return (
    <li className={`paper-${paper} slip flex rounded-[10px] ${active ? "animate-arrive outline-3 outline-ink" : ""}`}>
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
