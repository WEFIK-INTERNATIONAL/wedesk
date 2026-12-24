"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { useWords, type Say } from "@/components/words";
import type { CustomerJob } from "@/lib/jobs";
import { pace } from "@/lib/pace";
import { formatMoney } from "@/lib/price";
import { PAPER, isActive } from "@/lib/status";
import { remember } from "./memory";
import { statusText } from "./status-text";

const HEX = { white: "#ffffff", yellow: "#ffd42a", blue: "#8ec5ff", green: "#5fd98b", pink: "#ffb3c0", grey: "#cfd5dc" };

function printText(say: Say, f: { color: boolean; duplex: boolean; copies: number; range: string | null }): string {
  return [`${f.copies} × ${say(f.color ? "color" : "bw")}`, say(f.duplex ? "both_sides" : "one_side"), f.range].filter(Boolean).join(", ");
}

type Props = { slug: string; shop: string; token: string; first: CustomerJob; fresh: boolean };

/** The whole screen is the slip's colour, so its state can be read across a crowded counter. */
export function Slip({ slug, shop, token, first, fresh }: Props) {
  const { say, locale } = useWords();
  const [job, setJob] = useState(first);
  const [offline, setOffline] = useState(false);
  const [copied, setCopied] = useState(false);
  const paper = PAPER[job.status];
  const live = isActive(job.status);

  useEffect(() => remember(slug, token), [slug, token]);

  useEffect(() => {
    if (!live) return;
    const since = Date.now(); // the status last changed, or the page was opened
    let timer: ReturnType<typeof setTimeout>;
    let stop = false;
    async function look() {
      clearTimeout(timer);
      if (document.hidden) return; // coming back to the page asks at once
      const res = await fetch(`/api/s/${slug}/jobs/${token}`, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
      const news = res?.ok ? ((await res.json().catch(() => null)) as CustomerJob | null) : null;
      if (stop) return;
      setOffline(!news);
      if (news) setJob(news);
      wait();
    }
    // Every 15 seconds for somebody at the counter, every few minutes for a page left open all day.
    function wait() {
      clearTimeout(timer);
      timer = setTimeout(look, pace(Date.now() - since, 15_000, 300_000));
    }
    wait();
    document.addEventListener("visibilitychange", look);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [live, job.status, slug, token]);

  async function share() {
    const url = `${location.origin}${location.pathname}`;
    const text = say("share_text", { shop, code: job.code });
    try {
      if (navigator.share) await navigator.share({ title: shop, text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setCopied(true);
      }
    } catch {} // they closed the share sheet
  }

  const ahead = job.ahead === 0 ? say("ahead_none") : job.ahead === 1 ? say("ahead_one") : say("ahead_many", { count: job.ahead });
  const date = new Date(job.expiresAt).toLocaleString(`${locale}-IN-u-nu-latn`, {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const price = job.amount !== null ? formatMoney(job.amount) : job.estimate !== null ? say("about_price", { price: formatMoney(job.estimate) }) : null;

  return (
    <main className={`paper-${paper} flex-1 px-4 pt-6 pb-12 short:pt-3`}>
      {/* The page behind the slip, and the phone's own top bar. */}
      <style>{`html{background:${HEX[paper]};transition:background-color .5s}`}</style>
      <meta name="theme-color" content={HEX[paper]} />
      <div className="mx-auto max-w-md">
        <div className={`slip ${fresh ? "animate-slip-out" : ""}`}>
          <div className="stub-top bg-white px-6 pt-6 pb-7 text-center short:pt-3 short:pb-4">
            <p className="font-semibold">{shop}</p>
            <h1 className="mt-4 text-sm font-medium text-soft short:mt-1">{say("your_number")}</h1>
            <p className="digits mt-2 text-[clamp(4.5rem,min(24vw,27vh),8rem)]">{job.code}</p>
          </div>
          <div className="stub-bottom perforated-top bg-white px-6 py-6 short:pt-4">
            <div role="status" className="text-center">
              <p className="inline-block rounded-md bg-(--paper) px-4 py-2 text-xl font-bold transition-colors duration-500">{statusText(say, job.kind, job.status)}</p>
              {job.status === "received" && <p className="mt-2 font-semibold">{job.kind === "print" ? ahead : say("service_next")}</p>}
            </div>
            {live && <p className="mt-4 text-center text-sm">{say("show_number")}</p>}
            {offline && <p className="mt-3 text-center text-sm font-semibold text-alarm">{say("offline")}</p>}

            <ul className="mt-6 divide-y divide-line border-y border-line text-sm">
              {job.serviceName && <li className="py-3 text-base font-semibold">{job.serviceName}</li>}
              {job.files.map((f, i) => (
                <li key={i} className="flex items-start gap-3 py-3">
                  <Icon name={f.type === "pdf" ? "file" : "image"} className="mt-0.5 size-5" />
                  <div className="min-w-0">
                    <p className={`truncate font-semibold ${f.gone ? "text-soft line-through" : ""}`}>{f.name}</p>
                    <p className="text-soft">{f.gone ? say("file_gone") : printText(say, f)}</p>
                    {f.locked && !f.gone && <p className="mt-1">{say("locked")}</p>}
                  </div>
                </li>
              ))}
              {job.note && <li className="py-3 [overflow-wrap:anywhere]">{job.note}</li>}
              {price && (
                <li className="flex items-baseline justify-between gap-3 py-3">
                  {say(job.paid ? "paid" : "price")}
                  <strong className="text-lg">{price}</strong>
                </li>
              )}
            </ul>

            {live && (
              <button type="button" onClick={share} className="btn btn-line mt-5 w-full">
                <Icon name="share" />
                {copied ? say("copied") : say("share")}
              </button>
            )}
          </div>
        </div>

        {live && <p className="mt-5 text-center text-sm">{say("updates_itself")}</p>}

        {job.files.length > 0 && (
          <div className="mt-6 text-center text-sm">
            {job.files.some((f) => !f.gone) ? (
              <>
                <p>{say("deletes_on", { date })}</p>
                <DeleteFiles slug={slug} token={token} onDone={setJob} />
              </>
            ) : (
              <p className="font-semibold">{say("files_deleted")}</p>
            )}
          </div>
        )}

        <Link href={`/s/${slug}`} className="btn btn-quiet mt-8 w-full">
          {say("to_shop", { shop })}
        </Link>
      </div>
    </main>
  );
}

function DeleteFiles({ slug, token, onDone }: { slug: string; token: string; onDone: (job: CustomerJob) => void }) {
  const { say } = useWords();
  const box = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function go() {
    setState("busy");
    const res = await fetch(`/api/s/${slug}/jobs/${token}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return setState("failed");
    box.current?.close();
    onDone(await res.json());
  }

  return (
    <>
      <button type="button" className="btn btn-quiet mt-1 underline underline-offset-4" onClick={() => box.current?.showModal()}>
        <Icon name="trash" />
        {say("delete_files")}
      </button>
      <dialog ref={box} className="w-[min(24rem,calc(100vw-2rem))] rounded-lg p-6 text-left text-base" aria-labelledby="delete-ask">
        <p id="delete-ask" className="text-lg font-semibold">
          {say("delete_ask")}
        </p>
        {state === "failed" && <p className="mt-2 text-alarm">{say("error_network")}</p>}
        <div className="mt-5 grid gap-2">
          <button type="button" className="btn btn-alarm" onClick={go} disabled={state === "busy"}>
            {say("delete_yes")}
          </button>
          <button type="button" className="btn btn-line" onClick={() => box.current?.close()}>
            {say("delete_no")}
          </button>
        </div>
      </dialog>
    </>
  );
}
