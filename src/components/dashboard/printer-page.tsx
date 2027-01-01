"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useState, useTransition, type ReactNode } from "react";
import { accept, choose, disconnect, refuse, testPage } from "@/app/dashboard/printer/actions";
import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { Qr } from "@/components/qr";
import type { TestPage } from "@/lib/db";
import { APP, AUTO, isPrinting, PROGRAM, type Printer, type PrinterView, type System } from "@/lib/printer";
import { Confirm } from "./job-panel";
import { givenUp, OPEN_APP, time, wakeUp } from "./text";

type Chosen = { bw: string | null; color: string | null; auto: boolean; slip: boolean };
type Device = PrinterView & { seenAt: string; printers: Printer[]; chosen: Chosen; test: TestPage | null };
type Request = { name: string; system: System; code: string; printers: Printer[] };
/** `request`: null when nobody asks, "gone" when the code is wrong, used or too old. */
type Props = { shop: string; address: string; request: Request | "gone" | null; device: Device | null };

const kind = (system: System) => (system === "android" ? "phone" : "computer");

export function PrinterPage({ shop, address, request, device }: Props) {
  useNews(!device || !device.online || !device.printers.length || isPrinting(device.test?.state));
  const asks = request !== null && request !== "gone";
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-2xl">Printer</h1>
      {request === "gone" && (
        <section className="rounded-lg bg-pink-pale p-5">
          <h2 className="text-lg">This code no longer works</h2>
          <p className="mt-1">A code works once and for 15 minutes. Press Connect in WeDesk Printer. It opens WeDesk with a new one.</p>
        </section>
      )}
      {asks ? <Ask key={request.code} shop={shop} request={request} replaces={device?.name} /> : device ? <Connected device={device} /> : <Install address={address} />}
      {!asks && !device && <TypeCode />}
    </div>
  );
}

/** Looks again while something is about to change: nothing connected yet, no answer, a test page on its way. */
function useNews(soon: boolean) {
  const router = useRouter();
  useEffect(() => {
    let left = soon ? 150 : 20; // ten minutes. Every look counts towards the free hosting plan
    const timer = setInterval(
      () => {
        if (document.hidden) return;
        if (left-- > 0) router.refresh();
        else clearInterval(timer);
      },
      soon ? 4_000 : 30_000,
    );
    return () => clearInterval(timer);
  }, [soon, router]);
}

// ---------------------------------------------------------------- nothing connected yet

type Here = "windows" | "android" | "other";
function Install({ address }: { address: string }) {
  const [here, setHere] = useState<Here>("other");
  const [on, setOn] = useState<System>("windows");
  useEffect(() => {
    const found: Here = /Windows NT/.test(navigator.userAgent) ? "windows" : /Android/.test(navigator.userAgent) ? "android" : "other";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- known only in the browser
    setHere(found);
    if (found === "android" && APP.ready) setOn("android");
  }, []);
  return (
    <section className="rounded-lg bg-white p-5 lg:p-6">
      <h2 className="text-lg">Print with one press</h2>
      <p className="mt-1">Press Print on a job and all its files come out of your printer, with the copies, colour and sides the customer chose. No print window opens. It is free.</p>
      {APP.ready && (
        <>
          <p className="mt-5 text-sm font-semibold">What do you have in the shop?</p>
          <div role="group" aria-label="What do you have in the shop?" className="mt-1 grid grid-cols-2 overflow-hidden rounded-md shadow-[inset_0_0_0_2px_var(--color-ink)]">
            {(["windows", "android"] as const).map((s) => (
              <button key={s} type="button" aria-pressed={on === s} onClick={() => setOn(s)} className="min-h-12 border-r-2 border-ink px-2 font-semibold last:border-r-0 hover:bg-counter aria-pressed:bg-ink aria-pressed:text-white">
                {s === "windows" ? "A Windows PC" : "Only a phone"}
              </button>
            ))}
          </div>
        </>
      )}
      {on === "windows" ? (
        <>
          <p className="mt-4 text-soft">For every printer that works with a Windows 10 or 11 computer, by cable or by Wi-Fi. You press Print on that computer or on any phone.</p>
          {here === "windows" ? (
            <Steps file={PROGRAM.file} label="Download for Windows" help="/help#windows-warns">
              <li>Download it. If the browser says the file is not downloaded often, choose <b>Keep</b>.</li>
              <li>Open it. Windows does not know it yet and shows a blue window. Press <b>More info</b>, then <b>Run anyway</b>.</li>
              <li>Say <b>Yes</b> to install it. WeDesk opens again and asks you to accept this computer.</li>
            </Steps>
          ) : (
            <Elsewhere address={address}>Open this page on the computer your printer works with, and log in there.</Elsewhere>
          )}
          <p className="mt-5 text-sm text-soft">Some new Windows 11 computers open only programs from the Microsoft Store. WeDesk Printer is not there yet. On such a computer Print opens the print window, as before.{!APP.ready && " Without a computer it opens your phone\u2019s share menu."}</p>
        </>
      ) : (
        <>
          <p className="mt-4 text-soft">For a printer with Wi-Fi. An Android phone in the same Wi-Fi sends the jobs to it, and every phone can press Print.</p>
          {here === "android" ? (
            <Steps file={APP.file} label="Download the app" help="/help#android-warns">
              <li>Download it. If the phone warns about the file, tap <b>Download anyway</b>.</li>
              <li>Open it. Android asks whether your browser may install apps. Allow it, go back and tap <b>Install</b>. If Play Protect does not know the app, tap <b>More details</b>, then <b>Install anyway</b>.</li>
              <li>Open WeDesk Printer and tap <b>Connect to my shop</b>. If Android asks about notifications, tap <b>Allow</b>. WeDesk opens again and asks you to accept this phone.</li>
            </Steps>
          ) : (
            <Elsewhere address={address} scan>Open this page on the Android phone, and log in there.</Elsewhere>
          )}
          <p className="mt-5 text-sm text-soft">Do not give customers the password of this Wi-Fi. Somebody who knows how can read what goes to a printer in the same Wi-Fi.</p>
          <p className="mt-3 text-sm text-soft">On an iPhone Print opens the iPhone&apos;s own print menu, as before. Apple does not allow more.</p>
        </>
      )}
    </section>
  );
}

function Steps({ file, label, help, children }: { file: string; label: string; help: string; children: ReactNode }) {
  return (
    <>
      <a href={file} download className="btn btn-big mt-5 max-sm:w-full">
        <Icon name="save" className="size-6" />
        {label}
      </a>
      <ol className="mt-5 list-decimal space-y-2 pl-6 marker:font-bold">{children}</ol>
      <p className="mt-4">
        <Link className="link" href={help}>
          It does not open or install?
        </Link>
      </p>
    </>
  );
}

function Elsewhere({ address, scan = false, children }: { address: string; scan?: boolean; children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-5 flex flex-wrap items-center gap-5 rounded-md bg-counter p-4">
      {scan && <Qr value={address} label="QR code for this page" className="w-32 pointer-coarse:hidden" />}
      <div className="min-w-0 flex-1 basis-60">
        <p>{children}</p>
        <p className="mt-2 font-semibold [overflow-wrap:anywhere]">{address.replace(/^https?:\/\//, "")}</p>
        <button type="button" className="btn btn-line mt-3" onClick={() => navigator.clipboard.writeText(address).then(() => setCopied(true), () => {})}>
          <Icon name={copied ? "check" : "copy"} />
          {copied ? "Copied" : "Copy the address"}
        </button>
      </div>
    </div>
  );
}

/** For the program on one device and the login on another. */
function TypeCode() {
  const router = useRouter();
  return (
    <form
      className="rounded-lg bg-white p-5 lg:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/dashboard/printer?code=${encodeURIComponent(String(new FormData(e.currentTarget).get("code")))}`);
      }}
    >
      <label htmlFor="code" className="font-semibold">
        WeDesk Printer shows a code, and nothing happens here?
      </label>
      <div className="mt-2 flex gap-2">
        <input id="code" name="code" required minLength={8} maxLength={12} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="Type it here" className="field max-w-56 font-semibold uppercase placeholder:font-normal placeholder:normal-case" />
        <button className="btn btn-line shrink-0">Go on</button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- somebody asks

function Ask({ shop, request, replaces }: { shop: string; request: Request; replaces?: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState("");
  const answer = (yes: boolean) =>
    start(async () => {
      setFailed("");
      try {
        if (yes && !(await accept(request.code))) return setFailed("This code no longer works. Press Connect in WeDesk Printer to get a new one.");
        if (!yes) await refuse(request.code);
        router.replace("/dashboard/printer");
      } catch {
        setFailed("That did not go through. Check the internet connection and try again.");
      }
    });
  return (
    <section aria-labelledby="ask" className="slip mx-auto max-w-lg text-center">
      <div className="stub-top bg-yellow px-5 pt-6 pb-7">
        <h2 id="ask" className="text-lg [overflow-wrap:anywhere]">
          {request.name} wants to print for {shop}
        </h2>
        <p className="digits mt-5 text-[clamp(2rem,10.5vw,3.5rem)] whitespace-nowrap">
          {request.code.slice(0, 4)} {request.code.slice(4)}
        </p>
        <p className="mt-5 font-semibold">Does WeDesk Printer on that {kind(request.system)} show the same code?</p>
      </div>
      <div className="stub-bottom perforated-top bg-white p-5">
        {replaces && <p className="mb-4 rounded-md bg-yellow-pale px-3 py-2 text-sm font-semibold [overflow-wrap:anywhere]">It takes the place of {replaces}, which is connected now.</p>}
        {failed && <p role="alert" className="mb-4 rounded-md bg-pink-pale px-3 py-2 text-sm font-semibold">{failed}</p>}
        <div className="flex gap-2">
          <button type="button" className="btn btn-big flex-1" disabled={busy} onClick={() => answer(true)}>
            {busy ? "One moment…" : "Yes, accept"}
          </button>
          <button type="button" className="btn btn-line btn-big" disabled={busy} onClick={() => answer(false)}>
            No
          </button>
        </div>
        <p className="mt-4 text-sm text-soft">Say No if you did not just open WeDesk Printer yourself. What you accept gets your customers&apos; files.</p>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- connected

function Connected({ device }: { device: Device }) {
  const [busy, start] = useTransition();
  const [chosen, show] = useOptimistic(device.chosen);
  const [saved, setSaved] = useState<keyof Chosen | null>(null);
  const [failed, setFailed] = useState(false);
  const run = (work: () => Promise<unknown>) =>
    start(async () => {
      setFailed(false);
      await work().catch(() => setFailed(true));
    });
  const save = <K extends keyof Chosen>(what: K, value: Chosen[K]) =>
    start(async () => {
      show({ ...chosen, [what]: value });
      setFailed(false);
      setSaved(null);
      await choose({ [what]: value }).then(() => setSaved(what), () => setFailed(true));
    });
  const parts = [
    { what: "bw", label: "Black and white" },
    { what: "color", label: "Colour" },
  ] as const;
  return (
    <>
      <section aria-label="Connected device" className="rounded-lg bg-white p-5 lg:p-6">
        <div className="flex items-start gap-3">
          <Icon name={device.system === "android" ? "mobile" : "computer"} className="mt-0.5 size-7" />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg [overflow-wrap:anywhere]">{device.name}</h2>
            <p role="status" className="flex items-center gap-2 text-sm font-semibold">
              <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${device.online ? "bg-[#0b6b3a]" : "bg-alarm"}`} />
              {device.online ? "Connected" : `No answer since ${time(device.seenAt)}`}
            </p>
          </div>
        </div>
        {!device.online && (
          <div className="mt-4 rounded-md bg-pink-pale p-4">
            <p className="font-semibold">{wakeUp(device)}</p>
            <p className="mt-1 text-sm">
              {device.system === "android" ? "Phones stop apps to save battery. WeDesk Printer shows which switch of your phone prevents that." : "WeDesk Printer starts with Windows and sits next to the clock. A computer that sleeps cannot print."}{" "}
              <Link className="link" href="/help#no-answer">
                What to do
              </Link>
            </p>
            {device.system === "android" && (
              <a href={OPEN_APP} className="btn mt-3 hidden android:inline-flex">
                Open WeDesk Printer
              </a>
            )}
          </div>
        )}
        {failed && <p role="alert" className="mt-4 rounded-md bg-pink-pale px-4 py-3 text-sm font-semibold">That was not saved. Check the internet connection and try again.</p>}
      </section>

      <section aria-label="Which printer for what" className="rounded-lg bg-white p-5 lg:p-6">
        <h2 className="text-lg">Which printer for what</h2>
        {device.printers.length === 0 ? (
          <p className="mt-2">No printer found yet. {device.system === "android" ? "Is it switched on, and in the same Wi-Fi as the phone? In WeDesk Printer you can also add it by its address." : "Add it in Windows first, under Printers. It appears here by itself."}</p>
        ) : (
          <div className="mt-4 grid gap-6 sm:grid-cols-2">
            {parts.map(({ what, label }) => {
              const printer = device.printers.find((p) => p.name === chosen[what]);
              const test = device.test?.which === what ? device.test : null;
              return (
                <div key={what}>
                  <label htmlFor={what} className="flex justify-between text-sm font-semibold">
                    {label}
                    {saved === what && !busy && <span role="status" className="text-[#0b6b3a]">Saved</span>}
                  </label>
                  <select id={what} className="field mt-1 truncate" value={chosen[what] ?? ""} onChange={(e) => save(what, e.target.value || (what === "bw" ? chosen.bw! : null))}>
                    {what === "color" && <option value="">No colour printer</option>}
                    {chosen[what] && !printer && <option value={chosen[what]}>{chosen[what]} (not found)</option>}
                    {device.printers.map((p) => (
                      <option key={p.name}>{p.name}</option>
                    ))}
                  </select>
                  {printer ? (
                    <>
                      <p className="mt-2 text-sm text-soft">
                        {what === "color" && !printer.color && "This printer says it has no colour. "}
                        {printer.duplex ? "Prints both sides by itself." : "Prints one side. A job for both sides you print by hand, as before."}
                      </p>
                      <button type="button" className="btn btn-line mt-3" disabled={busy || isPrinting(test?.state)} onClick={() => run(() => testPage(what))}>
                        <Icon name="print" />
                        Print a test page
                      </button>
                      {test && (
                        <p role="status" className={`mt-2 text-sm font-semibold ${test.state === "failed" ? "text-alarm" : ""}`}>
                          {test.state === "done" ? "The test page is out." : test.state === "failed" ? givenUp(test.note ?? "error") : test.note ? givenUp(test.note).replace("Not printed: ", "Waiting: ") : "The test page is on its way…"}
                        </p>
                      )}
                    </>
                  ) : (
                    chosen[what] && <p className="mt-2 text-sm font-semibold text-alarm">This printer is no longer found. Switch it on, or choose another one.</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section aria-label="How it prints" className="divide-y divide-line rounded-lg bg-white px-5 py-1 lg:px-6">
        <Switch on={chosen.auto} onChange={(on) => save("auto", on)} label="Print new jobs without a press">
          Only while you are open, and never a job with a note, a password or more than {AUTO.pages} pages. Anybody with your QR code can send pages and not come, so this pauses while {AUTO.uncollected} printed jobs wait to be collected.
        </Switch>
        <Switch on={chosen.slip} onChange={(on) => save("slip", on)} label="Print the number before each job">
          One extra page with the job number, so that the papers of two customers do not get mixed up.
        </Switch>
      </section>
      <div className="flex justify-end">
        <Confirm label={`Disconnect ${device.name}`} icon="close" ask={`Disconnect ${device.name}? It stops printing at once. You can connect it again at any time.`} yes="Disconnect" busy={busy} onYes={() => run(disconnect)} />
      </div>
    </>
  );
}

function Switch({ on, onChange, label, children }: { on: boolean; onChange: (on: boolean) => void; label: string; children: ReactNode }) {
  return (
    <label className="flex items-start justify-between gap-4 py-4">
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-soft">{children}</span>
      </span>
      <input type="checkbox" className="switch mt-0.5" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
