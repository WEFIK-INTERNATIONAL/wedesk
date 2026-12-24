"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useAwake } from "@/components/awake";
import { Icon } from "@/components/icon";
import { useWords } from "@/components/words";
import { formatBytes } from "@/lib/files";
import type { Dict } from "@/lib/i18n";
import { MAX_COPIES, MAX_FILES, MAX_NOTE } from "@/lib/limits";
import { estimateAll, formatMoney, parseRange, type Rates } from "@/lib/price";
import { useUploads, type Problem, type Upload } from "./use-uploads";

type Choice = { color: boolean; duplex: boolean; copies: number; range: string | null };
const PLAIN: Choice = { color: false, duplex: false, copies: 1, range: null };
type Shop = { slug: string; name: string; rates: Rates; colorOn: boolean; duplexOn: boolean };

export function PrintForm({ shop }: { shop: Shop }) {
  const { say } = useWords();
  const router = useRouter();
  const { uploads, problems, setProblems, add, remove, retry, clear, token } = useUploads(shop.slug);
  const [all, setAll] = useState(PLAIN);
  const [each, setEach] = useState<Record<string, Choice>>({});
  const [separate, setSeparate] = useState(false);
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState<"no" | "when-ready" | "now">("no");
  const top = useRef<HTMLElement>(null);
  const jump = useRef(false);

  const one = uploads.length === 1;
  const perFile = separate && !one;
  const choiceFor = (u: Upload): Choice => (perFile ? (each[u.id] ?? all) : one ? all : { ...all, range: null });
  const choices = uploads.map((u) => ({ ...choiceFor(u), pages: u.pages }));
  const badRange = choices.some((c) => c.range !== null && !parseRange(c.range));
  const price = badRange ? null : estimateAll(shop.rates, choices.map((c) => ({ ...c, range: c.range && parseRange(c.range) })));

  const total = uploads.reduce((n, u) => n + u.size, 0);
  const sent = uploads.reduce((n, u) => n + u.sent, 0);
  const percent = total ? Math.floor((sent / total) * 100) : 0;
  const allDone = uploads.length > 0 && uploads.every((u) => u.state === "done");
  const stuck = uploads.some((u) => u.state === "failed");
  useAwake(uploads.length > 0 && !allDone && !stuck);

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    jump.current = !uploads.length;
    setSending("no"); // a new file needs a fresh look before it goes
    setPicking(true);
    await add([...files]);
    setPicking(false);
  }

  async function submit() {
    setSending("now");
    setProblems([]);
    try {
      const res = await fetch(`/api/s/${shop.slug}/jobs`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: token.current, note, files: uploads.map((u) => ({ id: u.id, ...choiceFor(u) })) }),
      });
      const body = await res.json();
      if (res.ok) {
        clear();
        // Replace, so that Back goes to the shop and not to an empty form.
        router.replace(`/s/${shop.slug}/job/${body.token}?new=1`);
        return;
      }
      if (body.error === "draft_expired") clear();
      setProblems([{ code: body.error }]);
    } catch {
      setProblems([{ code: "network" }]);
    }
    setSending("no");
  }

  // The first files are chosen, and the next question is how to print them. On a small phone it starts below the screen.
  const some = uploads.length > 0;
  useEffect(() => {
    if (!some || !jump.current) return;
    jump.current = false;
    top.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [some]);

  // They pressed Send before the upload was through: keep the promise once it is.
  const ready = sending === "when-ready" && allDone;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the upload finishing is what sends it
    if (ready) void submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per finished upload, not on every render
  }, [ready]);

  function press() {
    if (badRange) return setProblems([{ code: "bad_range" }]);
    if (allDone) void submit();
    else setSending("when-ready");
  }

  return (
    <main ref={top} className="mx-auto w-full max-w-xl -scroll-mt-24 px-4 pt-6 pb-40">
      {/* Pulling the page down would load it again, in the middle of an upload. */}
      <style>{"html{overscroll-behavior-y:none}"}</style>
      <div className="space-y-3">
        {uploads.length > 0 && (
          <ul className="space-y-2">
            {uploads.map((u) => (
              <FileRow key={u.id} upload={u} onRemove={() => (setSending("no"), remove(u.id))} onRetry={() => retry(u.id)} />
            ))}
          </ul>
        )}

        {uploads.length < MAX_FILES && <Picker first={!uploads.length} busy={picking} onPick={pick} />}
        <Problems list={problems} />
        {!stuck && uploads.some((u) => u.state !== "done") && (
          <p className="flex items-center gap-2 rounded-md bg-blue-pale px-4 py-3 text-sm font-semibold">
            <Icon name="warn" />
            {say("keep_open")}
          </p>
        )}
      </div>

      {!uploads.length ? (
        <div className="mt-6 space-y-5">
          <p className="flex gap-2.5">
            <Icon name="lock" className="mt-0.5 size-5" />
            {say("trust")}
          </p>
          <details className="group rounded-lg bg-white">
            <summary className="flex min-h-13 items-center justify-between gap-3 px-4 py-3 font-semibold">
              {say("help_title")}
              <Icon name="down" className="size-5 transition-transform group-open:rotate-180" />
            </summary>
            <p className="px-4 pb-4 text-sm">{say("help_text")}</p>
          </details>
        </div>
      ) : (
        <section aria-labelledby="how" className="mt-9">
          <h2 id="how" className="text-xl">
            {say("how_print")}
          </h2>
          <p className="mt-1 text-sm text-soft">{say("a4_note")}</p>
          {perFile ? (
            <div className="mt-4 space-y-4">
              {uploads.map((u) => (
                <fieldset key={u.id} className="rounded-lg bg-white p-4">
                  <legend className="float-left mb-3 w-full truncate font-semibold">{u.name}</legend>
                  <div className="clear-both">
                    <Settings shop={shop} value={choiceFor(u)} files={[u]} onChange={(c) => setEach((e) => ({ ...e, [u.id]: c }))} />
                  </div>
                </fieldset>
              ))}
            </div>
          ) : (
            <div className="mt-4">
              <Settings shop={shop} value={all} files={uploads} onChange={setAll} />
            </div>
          )}
          {!one && (
            <label className="mt-4 flex min-h-11 items-center gap-3 font-semibold">
              <input type="checkbox" className="switch" checked={separate} onChange={(e) => setSeparate(e.target.checked)} />
              {say("each_file")}
            </label>
          )}
          <label className="mt-6 block">
            <span className="font-semibold">{say("note")}</span>
            <textarea className="field mt-1.5" rows={2} maxLength={MAX_NOTE} value={note} onChange={(e) => setNote(e.target.value)} placeholder={say("note_hint")} />
          </label>
        </section>
      )}

      {uploads.length > 0 && (
        <div className="dock z-10">
          <div className="mx-auto flex max-w-xl items-center gap-4 px-4 py-3">
            {sending === "no" && (
              <p className="min-w-0 flex-1 text-sm leading-tight" aria-live="polite">
                {price === null ? (
                  <span className="font-semibold">{say("price_later")}</span>
                ) : (
                  <>
                    <strong className="block text-lg">{say("about_price", { price: formatMoney(price) })}</strong>
                    <span className="text-soft">{say("price_confirm")}</span>
                  </>
                )}
              </p>
            )}
            <button type="button" className="btn btn-big flex-[1.2]" onClick={press} disabled={sending !== "no" || stuck}>
              {stuck ? say("upload_failed") : sending === "now" ? say("sending") : sending === "when-ready" ? say("sends_after", { percent }) : say("send")}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function Picker({ first, busy, onPick }: { first: boolean; busy: boolean; onPick: (files: FileList | null) => void }) {
  const { say } = useWords();
  return (
    <label
      className={`flex items-center justify-center gap-3 rounded-lg font-bold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-link ${
        first ? "min-h-44 flex-col bg-yellow px-6 py-8 text-center text-xl active:brightness-95" : "min-h-13 bg-white text-base shadow-[inset_0_0_0_1.5px_var(--color-edge)]"
      } ${busy ? "animate-wait" : ""}`}
    >
      <input
        type="file"
        multiple
        accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
        className="sr-only"
        disabled={busy}
        onChange={(e) => {
          onPick(e.target.files);
          e.target.value = ""; // so the same file can be picked again after removing it
        }}
      />
      <Icon name="plus" className={first ? "size-10 rounded-full bg-ink p-2 text-white" : "size-5"} />
      {say(first ? "choose_files" : "add_files")}
      {first && <span className="text-sm font-medium">{say("choose_hint")}</span>}
    </label>
  );
}

function FileRow({ upload: u, onRemove, onRetry }: { upload: Upload; onRemove: () => void; onRetry: () => void }) {
  const { say } = useWords();
  const percent = Math.floor((u.sent / u.size) * 100);
  const state = {
    waiting: say("waiting"),
    uploading: say("uploading", { percent }),
    retrying: say("reconnecting"),
    done: say("uploaded"),
    failed: say("upload_failed"),
  }[u.state];
  const tone = u.state === "done" ? "text-[#0b6b3a]" : u.state === "failed" || u.state === "retrying" ? "text-alarm" : "text-ink";
  return (
    <li className="animate-arrive overflow-hidden rounded-lg bg-white">
      <div className="flex items-start gap-3 py-3 pr-1 pl-4">
        <Icon name={u.type === "pdf" ? "file" : "image"} className="mt-0.5 size-6" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{u.name}</p>
          <p className="figures flex flex-wrap items-center gap-x-3 text-sm text-soft">
            {u.type === "pdf" && u.pages !== null && <span>{u.pages === 1 ? say("one_page") : say("many_pages", { count: u.pages })}</span>}
            <span>{formatBytes(u.size)}</span>
            <span className={`inline-flex items-center gap-1 font-semibold ${tone}`} role={u.state === "uploading" ? undefined : "status"}>
              {u.state === "done" && <Icon name="check" className="size-4" />}
              {state}
            </span>
          </p>
          {u.locked && (
            <p className="mt-2 flex gap-2 text-sm">
              <Icon name="lock" className="mt-0.5 size-4" />
              {say("locked")}
            </p>
          )}
          {u.state === "failed" && (
            <button type="button" className="btn btn-line mt-2" onClick={onRetry}>
              {say("try_again")}
            </button>
          )}
        </div>
        <button type="button" className="btn btn-quiet px-3" aria-label={say("remove_file", { name: u.name })} onClick={onRemove}>
          <Icon name="close" />
        </button>
      </div>
      {u.state !== "done" && (
        <div className="h-1.5 bg-grey-pale">
          <div className={`h-full bg-ink transition-[width] duration-200 ${u.state === "retrying" ? "animate-wait" : ""}`} style={{ width: `${percent}%` }} />
        </div>
      )}
    </li>
  );
}

function Problems({ list }: { list: Problem[] }) {
  const { say } = useWords();
  return (
    <div role="alert">
      {list.length > 0 && (
        <ul className="animate-arrive space-y-1 rounded-md bg-pink-pale px-4 py-3 font-semibold">
          {list.map((p, i) => (
            <li key={i}>{say(`error_${p.code}` as keyof Dict, { name: p.name ?? "" })}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Settings({ shop, value, files, onChange }: { shop: Shop; value: Choice; files: Upload[]; onChange: (c: Choice) => void }) {
  const { say } = useWords();
  const name = useId();
  const set = (change: Partial<Choice>) => onChange({ ...value, ...change });
  const only = files.length === 1 ? files[0]! : null;
  const manyPages = !only || only.pages === null || only.pages > 1;
  return (
    <div className="space-y-5">
      {shop.colorOn && (
        <Options
          name={`${name}-color`}
          value={value.color}
          onChange={(color) => set({ color })}
          options={[
            { value: false, label: say("bw"), picture: <PageArt /> },
            { value: true, label: say("color"), picture: <PageArt color /> },
          ]}
        />
      )}
      {shop.duplexOn && manyPages && (
        <Options
          name={`${name}-sides`}
          value={value.duplex}
          onChange={(duplex) => set({ duplex })}
          options={[
            { value: false, label: say("one_side"), picture: <SidesArt /> },
            { value: true, label: say("both_sides"), picture: <SidesArt both /> },
          ]}
        />
      )}
      <div className="flex items-center justify-between gap-4">
        <span id={`${name}-copies`} className="font-semibold">
          {say("copies")}
        </span>
        <div role="group" aria-labelledby={`${name}-copies`} className="flex items-center gap-1">
          <button type="button" className="btn btn-line size-12 px-0" aria-label={say("fewer")} disabled={value.copies <= 1} onClick={() => set({ copies: value.copies - 1 })}>
            <Icon name="minus" />
          </button>
          <output className="digits w-16 text-center text-xl" aria-live="polite">
            {value.copies}
          </output>
          <button type="button" className="btn btn-line size-12 px-0" aria-label={say("more")} disabled={value.copies >= MAX_COPIES} onClick={() => set({ copies: value.copies + 1 })}>
            <Icon name="plus" />
          </button>
        </div>
      </div>
      {only && manyPages && (
        <div>
          <p id={`${name}-pages`} className="mb-2 font-semibold">
            {say("which_pages")}
          </p>
          <div role="radiogroup" aria-labelledby={`${name}-pages`} className="grid grid-cols-2 gap-2">
            <label className="choice">
              <input type="radio" className="sr-only" name={`${name}-range`} checked={value.range === null} onChange={() => set({ range: null })} />
              {say("all_pages")}
            </label>
            <label className="choice">
              <input type="radio" className="sr-only" name={`${name}-range`} checked={value.range !== null} onChange={() => set({ range: value.range ?? "" })} />
              {say("some_pages")}
            </label>
          </div>
          {value.range !== null && (
            <label className="mt-2 block text-sm">
              <span className="text-soft">{say("pages_example")}</span>
              <input
                autoFocus // it appears because they just asked for it
                className="field mt-1 text-base"
                value={value.range}
                maxLength={80}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={value.range.length > 0 && !parseRange(value.range)}
                onChange={(e) => set({ range: e.target.value })}
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
}

type Option = { value: boolean; label: string; picture: ReactNode };
function Options({ name, value, onChange, options }: { name: string; value: boolean; onChange: (v: boolean) => void; options: Option[] }) {
  return (
    <div role="radiogroup" className="grid grid-cols-2 gap-2">
      {options.map((o) => (
        <label key={o.label} className="choice flex-col justify-center gap-2 py-4 text-center">
          <input type="radio" className="sr-only" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          {o.picture}
          {o.label}
        </label>
      ))}
    </div>
  );
}

/** A little printed page, grey or in colour, for people who would rather look than read. */
function PageArt({ color = false }: { color?: boolean }) {
  const [a, b, c] = color ? ["#ef3e52", "#1c7ed6", "#f5b400"] : ["#3b3d44", "#8a8f99", "#bfc4cc"];
  return (
    <svg viewBox="0 0 40 48" className="h-12" aria-hidden="true">
      <path d="M4 2h24l8 8v36H4z" fill="#fff" stroke="#17181c" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="14" cy="17" r="5" fill={a} />
      <path d="m18 26 7-10 7 10z" fill={b} />
      <path d="M9 31h22v3.5H9z" fill={c} />
      <path d="M9 38h15v2.5H9z" fill={b} />
    </svg>
  );
}

function SidesArt({ both = false }: { both?: boolean }) {
  return (
    <svg viewBox="0 0 64 48" className="h-12" aria-hidden="true" fill="#fff" stroke="#17181c" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      {both ? (
        <>
          <path d="M34 4h22v36H34z" />
          <path d="M8 8h22v36H8z" />
          <path d="M13 17h12M13 23h12M13 29h8" />
          <path d="M39 13h12M39 19h12M39 25h8" />
        </>
      ) : (
        <>
          <path d="M21 6h22v36H21z" />
          <path d="M26 15h12M26 21h12M26 27h8" />
        </>
      )}
    </svg>
  );
}
