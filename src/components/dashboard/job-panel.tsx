"use client";

import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { changeStatus, deleteFiles, finishJob, updateBill, type JobAnswer } from "@/app/dashboard/actions";
import { Icon } from "@/components/icon";
import { formatBytes } from "@/lib/files";
import type { JobDetail, JobView, PaidBy } from "@/lib/jobs";
import { ACTIVE, isActive, PAPER, shopLabel, type Status } from "@/lib/status";
import { canShareFiles, fetchFile, forgetFile, onPhone, printFile, shareFile } from "./print-file";
import { day, EVENTS, span, time } from "./text";

export type Undo = { id: string; text: string; run: () => Promise<unknown> };
type Props = {
  job: JobView | JobDetail;
  now: number | null;
  onClose: () => void;
  onAnswer: (answer: JobAnswer, undo?: Undo) => void;
};

/** Set once this phone has handed a file to its share menu: the owner knows the way from then on. */
const SHARED = "wedesk:shared";
const PAID: { by: PaidBy; label: string }[] = [
  { by: "cash", label: "Cash" },
  { by: "upi", label: "UPI" },
  { by: "other", label: "Other" },
];
const paidWord = (by: PaidBy) => ({ cash: "cash", upi: "UPI", other: "another way" })[by];
const rupees = (paise: number | null) => (paise === null ? "" : String(paise / 100));

export function JobPanel({ job, now, onClose, onAnswer }: Props) {
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState("");
  const [amount, setAmount] = useState(rupees(job.amount ?? job.estimate));
  const [shopNote, setShopNote] = useState(job.shopNote);
  const saved = useRef({ amount, shopNote: job.shopNote });
  const [hint, setHint] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- known only in the browser
  useEffect(() => setHint(onPhone() && canShareFiles() && !localStorage.getItem(SHARED)), []);
  const live = isActive(job.status);
  const bill = { amount, shopNote };

  /** Price and note save themselves on leaving the box. The buttons stay usable, or the click that left it would be lost. */
  async function autosave() {
    if (amount === saved.current.amount && shopNote === saved.current.shopNote) return;
    const answer = await updateBill(job.id, bill).catch(() => null);
    if (!answer) return setNotice("The price was not saved. Check the internet connection.");
    setNotice(answer.error ?? "");
    if (!answer.error) saved.current = bill;
    onAnswer(answer);
  }

  function run(work: () => Promise<JobAnswer>, undo?: Undo) {
    start(async () => {
      setNotice("");
      try {
        const answer = await work();
        onAnswer(answer, answer.moved ? undo : undefined);
        if (answer.error) setNotice(answer.error);
        else if (!answer.moved) setNotice(answer.job ? `This job was already changed on another screen. It is now “${shopLabel(answer.job.status, answer.job.kind)}”.` : "This job no longer exists.");
      } catch {
        setNotice("That did not go through. Check the internet connection and try again.");
      }
    });
  }

  const move = (to: Status) => run(() => changeStatus(job.id, job.status, to));

  function finish(by: PaidBy | null) {
    const back = job.status;
    run(() => finishJob(job.id, back, bill, by), {
      id: job.id,
      text: `${job.code} finished${by ? `, ${amount ? `₹${amount} ` : ""}${paidWord(by)}` : ", not paid yet"}`,
      run: async () => onAnswer(await changeStatus(job.id, "completed", back)),
    });
  }

  const notOpened = (e: unknown) => setNotice(e instanceof Error && e.message.length < 80 ? e.message : "The file could not be opened. Try again.");

  /** Resolves to true when the phone wants a second tap. */
  async function print(file: JobView["files"][number]): Promise<boolean> {
    setNotice("");
    try {
      if (onPhone() && canShareFiles()) {
        const how = await shareFile(file.id, file.name, file.type);
        if (how !== "done") return how === "again";
        localStorage.setItem(SHARED, "1");
      } else if (onPhone() || !(await printFile(file.id, file.type))) window.open(`/api/files/${file.id}`, "_blank", "noopener");
      // Printing is starting on the job. One click less, and the other screen sees it at once.
      if (job.status === "received") move("processing");
    } catch (e) {
      notOpened(e);
    }
    return false;
  }

  const left = job.files.filter((f) => !f.gone);
  const goesIn = now === null ? "" : span(new Date(job.expiresAt).getTime() - now);

  return (
    <article className={`paper-${PAPER[job.status]} mx-auto flex min-h-full max-w-4xl flex-col`} aria-busy={busy}>
      <header className="bg-(--paper) px-4 pt-3 pb-5 transition-colors duration-300 lg:px-8 lg:pt-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="digits text-[clamp(3.5rem,9vw,5.5rem)]">{job.code}</p>
            <p className="mt-2 font-semibold">
              {job.serviceName ?? `${job.files.length} ${job.files.length === 1 ? "file" : "files"}`}
              <span className="font-normal">
                , {time(job.submittedAt)}
                {now !== null && ` (${span(now - new Date(job.submittedAt).getTime())})`}
              </span>
            </p>
          </div>
          <button type="button" className="btn btn-quiet -mr-2 px-3" onClick={onClose} aria-label="Close job">
            <Icon name="close" className="size-6" />
          </button>
        </div>

        {live ? (
          <div role="group" aria-label="Status" className="mt-5 grid max-w-md grid-cols-3 overflow-hidden rounded-md bg-white shadow-[inset_0_0_0_2px_var(--color-ink)]">
            {ACTIVE.map((s) => (
              <button key={s} type="button" disabled={busy} aria-pressed={job.status === s} onClick={() => job.status !== s && move(s)} className="min-h-12 border-r-2 border-ink font-semibold last:border-r-0 hover:bg-counter aria-pressed:bg-ink aria-pressed:text-white">
                {shopLabel(s, job.kind)}
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="text-lg font-bold">
              {shopLabel(job.status, job.kind)}
              {job.status === "completed" && !job.paidBy && (job.amount ?? 0) > 0 && ", not paid yet"}
              {job.closedAt && <span className="font-normal">, {`${day(job.closedAt)}, ${time(job.closedAt)}`}</span>}
            </p>
            {!job.purged && job.status !== "expired" && (
              <button type="button" className="btn btn-line" disabled={busy} onClick={() => move("ready")}>
                <Icon name="undo" />
                Open again
              </button>
            )}
          </div>
        )}
      </header>

      <div className="space-y-4 px-4 pt-4 pb-8 lg:px-8 lg:pt-6">
        {notice && (
          <p role="alert" className="animate-arrive rounded-md bg-pink-pale px-4 py-3 font-semibold">
            {notice}
          </p>
        )}

        {(job.customerName || job.customerPhone) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-white p-4">
            <p className="font-semibold">
              {job.customerName || "Customer"} <span className="figures font-normal whitespace-nowrap">{job.customerPhone}</span>
            </p>
            {job.customerPhone && (
              <span className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
                <a href={`tel:${job.customerPhone}`} className="btn btn-line">
                  <Icon name="phone" />
                  Call
                </a>
                <a href={`https://wa.me/${job.customerPhone.slice(1)}`} target="_blank" rel="noopener noreferrer" className="btn btn-line">
                  <Icon name="chat" />
                  WhatsApp
                </a>
              </span>
            )}
          </div>
        )}

        {job.note && (
          <div className="rounded-lg bg-yellow-pale p-4">
            <h3 className="text-sm font-semibold">Note from the customer</h3>
            <p className="mt-1 text-lg [overflow-wrap:anywhere] whitespace-pre-line">{job.note}</p>
          </div>
        )}

        {hint && left.length > 0 && <p className="text-sm text-soft">Print opens your phone&apos;s share menu. Choose Print or your printer&apos;s app there.</p>}
        {job.files.length > 0 && (
          <ul className="space-y-3">
            {job.files.map((f) => (
              // A new card once the file is gone, so that nothing of it stays in this tab's memory.
              <FileCard key={`${f.id} ${f.gone}`} file={f} onPrint={() => print(f)} onFail={notOpened} onDelete={() => run(() => deleteFiles(job.id, f.id))} busy={busy} />
            ))}
          </ul>
        )}

        <label className="block">
          <span className="text-sm font-semibold">Private note, only you see it</span>
          <input className="field mt-1" maxLength={150} autoComplete="off" value={shopNote} onChange={(e) => setShopNote(e.target.value)} onBlur={autosave} placeholder="For example: pays on Friday" />
        </label>

        <footer className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 pt-2 text-sm">
          {"events" in job && (
            <ol className="figures space-y-0.5 text-soft">
              {job.events.map((e, i) => (
                <li key={i}>
                  <span className="inline-block w-20">{time(e.at)}</span>
                  {EVENTS[e.type] ?? e.type}
                </li>
              ))}
            </ol>
          )}
          <div className="flex flex-col items-start gap-1 sm:items-end">
            {left.length > 0 && (
              <>
                <p>Files delete themselves in {goesIn}</p>
                <Confirm label="Delete all files now" icon="trash" ask="Delete all files of this job? They cannot be brought back." yes="Delete files" busy={busy} onYes={() => run(() => deleteFiles(job.id))} />
              </>
            )}
            {live && <Confirm label="Cancel this job" icon="close" ask={`Cancel job ${job.code}? The customer will see that it was cancelled.`} yes="Cancel the job" busy={busy} onYes={() => move("cancelled")} />}
          </div>
        </footer>
      </div>

      <section aria-label="Payment" className="sticky bottom-0 z-10 mt-auto border-t border-line bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-8 lg:py-4">
        <div className="flex flex-wrap items-end gap-2">
          <label className="block w-28 flex-1 sm:flex-none">
            <span className="block text-xs font-semibold">
              {job.amount === null && job.estimate !== null ? "Estimate, ₹" : "Price, ₹"}
            </span>
            <input className="field figures mt-1 h-12 text-xl font-bold" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} onBlur={autosave} />
          </label>
          {live && (
            <button type="button" className="btn btn-line min-h-12 flex-1 sm:order-last sm:flex-none" disabled={busy} onClick={() => finish(null)}>
              Pays later
            </button>
          )}
          {live || (job.status === "completed" && !job.paidBy) ? (
            <div role="group" aria-label={live ? "Take payment and finish the job" : "Record the payment"} className="grid w-full grid-cols-3 gap-2 sm:w-auto sm:flex-1">
              {PAID.map(({ by, label }) => (
                <button key={by} type="button" className="btn min-h-12 text-lg" disabled={busy} onClick={() => (live ? finish(by) : run(() => updateBill(job.id, bill, by)))}>
                  {label}
                </button>
              ))}
            </div>
          ) : (
            job.paidBy && <p className="flex min-h-12 items-center font-semibold">Paid, {paidWord(job.paidBy)}</p>
          )}
        </div>
      </section>
    </article>
  );
}

type FileProps = { file: JobView["files"][number]; onPrint: () => Promise<boolean>; onFail: (e: unknown) => void; onDelete: () => void; busy: boolean };
function FileCard({ file: f, onPrint, onFail, onDelete, busy }: FileProps) {
  const [look, setLook] = useState<Blob | null>(null);
  const [opening, setOpening] = useState(false);
  const [printing, setPrinting] = useState<"no" | "opening" | "again">("no");
  const src = `/api/files/${f.id}`;
  useEffect(() => () => forgetFile(f.id), [f.id]);

  /** Beside the job on a computer. In its own tab on a phone, where browsers cannot show a PDF inside a page. */
  async function view() {
    if (look) return setLook(null);
    if (f.type === "pdf" && !(navigator.pdfViewerEnabled && matchMedia("(min-width: 1024px)").matches)) return void window.open(src, "_blank", "noopener");
    setOpening(true);
    await fetchFile(f.id).then(setLook, onFail);
    setOpening(false);
  }

  return (
    <li className="overflow-hidden rounded-lg bg-white">
      <div className="p-4 lg:p-5">
        <div className="flex items-start gap-3">
          <Icon name={f.type === "pdf" ? "file" : "image"} className="mt-0.5 size-6" />
          <div className="min-w-0 flex-1">
            <h3 className={`text-base leading-snug font-semibold [overflow-wrap:anywhere] ${f.gone ? "text-soft line-through" : ""}`}>{f.name}</h3>
            <p className="figures text-sm text-soft">
              {f.gone ? "Deleted" : [f.type === "pdf" && (f.pages === null ? "Pages unknown" : `${f.pages} ${f.pages === 1 ? "page" : "pages"}`), f.type.toUpperCase(), formatBytes(f.size)].filter(Boolean).join(", ")}
            </p>
          </div>
          {!f.gone && (
            <span className="-mt-2 -mr-2">
              <Confirm label={`Delete ${f.name}`} icon="trash" short ask={`Delete “${f.name}”? It cannot be brought back.`} yes="Delete file" busy={busy} onYes={onDelete} />
            </span>
          )}
        </div>

        <ul className="mt-3 flex flex-wrap gap-2 font-semibold" aria-label="Print settings">
          <Setting strong={f.copies > 1}>{f.copies === 1 ? "1 copy" : `${f.copies} copies`}</Setting>
          <Setting strong={f.color}>
            {f.color && <span aria-hidden="true" className="size-3 rounded-full bg-[conic-gradient(#ef3e52,#f5b400,#2fae66,#1c7ed6,#ef3e52)]" />}
            {f.color ? "Colour" : "Black and white"}
          </Setting>
          <Setting strong={f.duplex}>{f.duplex ? "Both sides" : "One side"}</Setting>
          {f.range && <Setting strong>Only pages {f.range}</Setting>}
        </ul>

        {f.locked && !f.gone && (
          <p className="mt-3 flex items-center gap-2 text-sm font-semibold">
            <Icon name="lock" />
            May ask for a password. The customer was told to give it to you here.
          </p>
        )}

        {!f.gone && (
          <div className="mt-4 flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-3">
            <button
              type="button"
              className={`btn min-w-28 max-sm:min-w-0 max-sm:px-1 ${printing === "again" ? "max-sm:col-span-full" : ""}`}
              disabled={busy}
              aria-busy={printing === "opening"}
              onClick={async () => {
                setPrinting("opening");
                setPrinting((await onPrint()) ? "again" : "no");
              }}
            >
              <Icon name="print" />
              {printing === "opening" ? "Opening…" : printing === "again" ? "The file is ready. Tap to print" : "Print"}
            </button>
            <button type="button" className="btn btn-line max-sm:px-1" onClick={view} aria-busy={opening} aria-expanded={look !== null}>
              <Icon name="eye" />
              {opening ? "Opening…" : look ? "Hide" : "View"}
            </button>
            <a href={`${src}?save=1`} className="btn btn-line max-sm:px-1" download>
              <Icon name="save" />
              Save
            </a>
          </div>
        )}
      </div>
      {look && !f.gone && <Look blob={look} pdf={f.type === "pdf"} name={f.name} />}
    </li>
  );
}

/** Shows a file that is already in this tab's memory. Its address lives only as long as it is on the screen. */
function Look({ blob, pdf, name }: { blob: Blob; pdf: boolean; name: string }) {
  const show = useCallback(
    (el: HTMLIFrameElement | HTMLImageElement | null) => {
      if (!el) return;
      const address = URL.createObjectURL(blob);
      el.src = pdf ? `${address}#navpanes=0&view=FitH` : address;
      return () => URL.revokeObjectURL(address);
    },
    [blob, pdf],
  );
  // eslint-disable-next-line @next/next/no-img-element -- private file, must not pass through the image optimiser
  return pdf ? <iframe ref={show} title={name} className="h-[70vh] w-full border-t border-line" /> : <img ref={show} alt={name} className="max-h-[70vh] w-full border-t border-line bg-counter object-contain" />;
}

/** Anything other than "one plain black and white copy" is filled in, because that is what gets printed wrong. */
function Setting({ strong, children }: { strong: boolean; children: React.ReactNode }) {
  return <li className={`flex items-center gap-1.5 rounded-sm px-2.5 py-1 ${strong ? "bg-ink text-white" : "bg-grey-pale"}`}>{children}</li>;
}

type ConfirmProps = { label: string; icon: "trash" | "close"; ask: string; yes: string; busy: boolean; short?: boolean; onYes: () => void };
function Confirm({ label, icon, ask, yes, busy, short = false, onYes }: ConfirmProps) {
  const box = useRef<HTMLDialogElement>(null);
  const question = useId();
  return (
    <>
      <button type="button" className={`btn btn-quiet ${short ? "px-3" : "-mr-3 text-sm"}`} aria-label={short ? label : undefined} disabled={busy} onClick={() => box.current?.showModal()}>
        <Icon name={icon} />
        {!short && label}
      </button>
      <dialog ref={box} className="w-[min(26rem,calc(100vw-2rem))] rounded-lg p-6 text-left text-base" aria-labelledby={question}>
        <p id={question} className="text-lg font-semibold [overflow-wrap:anywhere]">{ask}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-line" onClick={() => box.current?.close()}>
            Keep it
          </button>
          <button
            type="button"
            className="btn btn-alarm"
            onClick={() => {
              box.current?.close();
              onYes();
            }}
          >
            {yes}
          </button>
        </div>
      </dialog>
    </>
  );
}
