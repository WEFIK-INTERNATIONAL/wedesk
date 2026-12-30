"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { logOut, logOutOthers, saveHours, saveKeep, saveLook, savePassword, savePrices, saveShop, type SettingsState } from "@/app/dashboard/settings/actions";
import { Field, FormNote } from "@/components/form";
import { Icon } from "@/components/icon";
import Link from "@/components/link";
import type { Shop } from "@/lib/db";
import type { PrinterView } from "@/lib/printer";
import { LOCALE_NAMES } from "@/lib/i18n/common";
import { BOARDS, boardOf, type Board } from "@/lib/look";
import { day, time } from "./text";
import { ThisPhone, type Push } from "./this-phone";

type Props = {
  email: string;
  push: Push;
  devices: { id: number; device: string; seenAt: string; here: boolean }[];
  shop: Omit<Shop, "id" | "ownerId" | "createdAt" | "paused">;
  printer: PrinterView | null;
};

/** The sections in their order on the page, for jumping on a phone, where the page is seven screens long. */
const PARTS = [
  ["printer", "Printer"],
  ["shop", "Your shop"],
  ["look", "Signboard"],
  ["hours", "Hours"],
  ["prices", "Prices"],
  ["files", "Deleting files"],
  ["this-phone", "This phone"],
  ["password", "Password"],
  ["devices", "Devices"],
] as const;
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const rupees = (paise: number | null) => (paise === null ? "" : String(paise / 100));

export function Settings({ email, push, devices, shop, printer }: Props) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-2xl">Settings</h1>
      <nav aria-label="Settings" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:hidden">
        {PARTS.map(([id, name]) => (
          <a key={id} href={`#${id}`} className="btn btn-line justify-between px-3 text-sm">
            {name}
            <Icon name="down" className="size-4" />
          </a>
        ))}
      </nav>

      <section id="printer" className="flex -scroll-mt-20 flex-wrap items-center justify-between gap-4 rounded-lg bg-white p-5 lg:p-6">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-lg">Printer</h2>
          <p className="text-sm text-soft [overflow-wrap:anywhere]">{printer ? `${printer.name} is ${printer.online ? "connected" : "not answering"}.` : "Print a whole job with one press, without the print window."}</p>
        </div>
        <Link href="/dashboard/printer" className="btn btn-line">
          <Icon name="print" />
          {printer ? "Printer settings" : "Set it up"}
        </Link>
      </section>

      <Section id="shop" title="Your shop" text="Customers see this on your page." action={saveShop}>
        {(e) => (
          <>
            <Field label="Shop name" name="name" required maxLength={60} defaultValue={shop.name} error={e.name} />
            <Field label="One line about the shop" name="about" maxLength={160} defaultValue={shop.about} error={e.about} />
            <Field label="Address" name="address" maxLength={200} defaultValue={shop.address} error={e.address} hint="Add a landmark. People look for it." />
            <Field label="Google Maps link" name="mapUrl" type="url" placeholder="https://" defaultValue={shop.mapUrl} error={e.mapUrl} hint="In Google Maps, open your shop, tap Share and copy the link." />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Phone for customers" name="phone" type="tel" defaultValue={shop.phone} error={e.phone} hint="Leave empty to keep it private." />
              <Field label="WhatsApp for customers" name="whatsapp" type="tel" defaultValue={shop.whatsapp} error={e.whatsapp} hint="Leave empty to keep it private." />
            </div>
            <label className="block text-sm font-semibold">
              Language your page opens in
              <select name="language" className="field mt-1 text-base font-normal" defaultValue={shop.language}>
                {Object.entries(LOCALE_NAMES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
              <span className="mt-1 block font-normal text-soft">Customers can always switch. Phones set to Hindi or Bengali switch by themselves.</span>
            </label>
          </>
        )}
      </Section>

      <Look shop={shop} />

      <Section id="hours" title="Opening hours" text="Files sent while you are closed wait for you. Their deletion clock starts when you open." action={saveHours}>
        {(e) => <Week shop={shop} errors={e} />}
      </Section>

      <Section id="prices" title="Print prices" text="Customers see an estimate before they send. You always decide the final price." action={savePrices}>
        {(e) => (
          <>
            <Prices title="Black and white" single="bwSingle" double="bwDouble" rate={shop.rates.bw} errors={e} />
            <Prices title="Colour" single="colorSingle" double="colorDouble" rate={shop.rates.color} errors={e} />
            <Tick name="colorOn" defaultChecked={shop.colorOn}>
              We print in colour
            </Tick>
            <Tick name="duplexOn" defaultChecked={shop.duplexOn}>
              We print on both sides
            </Tick>
          </>
        )}
      </Section>

      <Section id="files" title="Deleting files" text="Files are deleted by themselves. Shorter times are safer for your customers." action={saveKeep}>
        {() => (
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              After a job is finished
              <select name="keepDoneHours" className="field mt-1 text-base font-normal" defaultValue={shop.keepDoneHours}>
                <option value={0}>At once</option>
                <option value={1}>After 1 hour</option>
                <option value={6}>After 6 hours</option>
                <option value={24}>After 24 hours</option>
                <option value={48}>After 48 hours</option>
              </select>
            </label>
            <label className="block text-sm font-semibold">
              If the customer does not come
              <select name="keepWaitingHours" className="field mt-1 text-base font-normal" defaultValue={shop.keepWaitingHours}>
                <option value={12}>After 12 hours</option>
                <option value={24}>After 24 hours</option>
                <option value={48}>After 2 days</option>
                <option value={72}>After 3 days</option>
              </select>
            </label>
          </div>
        )}
      </Section>

      <ThisPhone push={push} />

      <Section id="password" title="Password" text={`You log in as ${email}.`} action={savePassword} button="Change password" clears>
        {(e) => (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Current password" name="current" type="password" autoComplete="current-password" required error={e.current} />
            <Field label="New password" name="next" type="password" autoComplete="new-password" required minLength={8} error={e.next} hint="At least 8 characters." />
          </div>
        )}
      </Section>

      <section id="devices" className="rounded-lg bg-white p-5 lg:p-6">
        <h2 className="text-lg">Logged-in devices</h2>
        <ul className="mt-3 divide-y divide-line">
          {devices.map((d) => (
            <li key={d.id} className="flex justify-between gap-4 py-2.5">
              <span className="font-semibold">{d.device}</span>
              <span className="text-sm text-soft">{d.here ? "This device" : `Last used ${day(d.seenAt)}, ${time(d.seenAt)}`}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2">
          {devices.length > 1 && (
            <form action={logOutOthers}>
              <button className="btn btn-line">Log out the other devices</button>
            </form>
          )}
          <form action={logOut}>
            <button className="btn btn-line">Log out here</button>
          </form>
        </div>
      </section>
    </div>
  );
}

type SectionProps = {
  id: string;
  title: string;
  text: string;
  action: (state: SettingsState, form: FormData) => Promise<SettingsState>;
  button?: string;
  /** Empties the form once it has been saved. For passwords. */
  clears?: boolean;
  children: (errors: Record<string, string>) => ReactNode;
};

function Section({ id, title, text, action: save, button = "Save", clears = false, children }: SectionProps) {
  const [state, action, busy] = useActionState(save, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (clears && state?.saved) form.current?.reset();
  }, [state, clears]);
  return (
    // onSubmit instead of action, so that React keeps what was typed when something needs correcting.
    <form
      ref={form}
      id={id}
      className="-scroll-mt-20 space-y-5 rounded-lg bg-white p-5 lg:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <div>
        <h2 className="text-lg">{title}</h2>
        <p className="text-sm text-soft">{text}</p>
      </div>
      {children(state?.errors ?? {})}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={busy}>
          {busy ? "Saving…" : button}
        </button>
        <FormNote error={state?.errors.form} ok={busy ? undefined : state?.saved} />
      </div>
    </form>
  );
}

function Tick({ children, ...input }: ComponentProps<"input">) {
  return (
    <label className="flex min-h-11 items-center gap-3 font-semibold">
      <input type="checkbox" className="size-5 accent-ink" {...input} />
      {children}
    </label>
  );
}

type PricesProps = { title: string; single: string; double: string; rate: { single: number | null; double: number | null }; errors: Record<string, string> };
function Prices({ title, single, double, rate, errors }: PricesProps) {
  return (
    <fieldset>
      <legend className="font-semibold">{title}</legend>
      <div className="mt-2 grid grid-cols-2 gap-3 sm:gap-4">
        <Field label="One side, ₹ a page" name={single} inputMode="decimal" autoComplete="off" defaultValue={rupees(rate.single)} error={errors[single]} />
        <Field label="Both sides, ₹ a sheet" name={double} inputMode="decimal" autoComplete="off" defaultValue={rupees(rate.double)} error={errors[double]} hint="Leave empty to charge for each page." />
      </div>
    </fieldset>
  );
}

function Week({ shop, errors }: { shop: Props["shop"]; errors: Record<string, string> }) {
  const [open, setOpen] = useState(DAYS.map((_, d) => (shop.hours.length === 7 ? shop.hours[d] !== null : d !== 6)));
  const box = useRef<HTMLDivElement>(null);

  function copyMonday() {
    const input = (name: string) => box.current?.querySelector<HTMLInputElement>(`[name="${name}"]`);
    for (let d = 1; d < 7; d++) {
      for (const part of ["open", "close"]) {
        const target = input(`${part}-${d}`);
        if (target) target.value = input(`${part}-0`)?.value ?? "";
      }
    }
  }

  return (
    <div ref={box}>
      <ul className="divide-y divide-line">
        {DAYS.map((name, d) => (
          <li key={name} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
            <label className="flex min-h-11 w-40 items-center gap-3 font-semibold">
              <input type="checkbox" className="switch" name={`on-${d}`} checked={open[d]} onChange={(e) => setOpen(open.map((o, i) => (i === d ? e.target.checked : o)))} />
              {name}
            </label>
            {open[d] ? (
              <span className="flex items-center gap-2 max-sm:w-full">
                <input type="time" className="field w-auto min-w-0 max-sm:flex-1" name={`open-${d}`} aria-label={`${name} opens`} defaultValue={shop.hours[d]?.open ?? "09:00"} required />
                to
                <input type="time" className="field w-auto min-w-0 max-sm:flex-1" name={`close-${d}`} aria-label={`${name} closes`} defaultValue={shop.hours[d]?.close ?? "21:00"} required />
              </span>
            ) : (
              <span className="text-soft">Closed</span>
            )}
            {Object.entries(errors).map(([path, text]) => (path === `${d}` || path.startsWith(`${d}.`)) && <p key={path} className="w-full text-sm font-semibold text-alarm">{text}</p>)}
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-quiet mt-1 -ml-3 text-sm" onClick={copyMonday}>
        <Icon name="copy" />
        Use Monday&apos;s times for every open day
      </button>
    </div>
  );
}

function Look({ shop }: { shop: Props["shop"] }) {
  const [board, setBoard] = useState(shop.board as Board);
  const [preview, setPreview] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [problem, setProblem] = useState("");
  const small = useRef<Blob | null>(null);
  const colours = boardOf(board);
  const picture = preview ?? (shop.logoVersion !== null && !gone ? `/api/s/${shop.slug}/logo?v=${shop.logoVersion}` : null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setProblem("");
    try {
      small.current = await shrink(file);
      setPreview(URL.createObjectURL(small.current));
      setGone(false);
    } catch {
      setProblem("This picture could not be opened. Choose a JPG or PNG.");
    }
  }

  async function save(state: SettingsState, form: FormData) {
    form.delete("picked");
    if (gone) form.set("removeLogo", "1");
    else if (small.current) form.set("logo", small.current);
    return saveLook(state, form);
  }

  return (
    <Section id="look" title="Signboard" text="The colour and logo on your page and on your QR poster." action={save}>
      {(e) => (
        <>
          <div className="flex min-h-28 items-center gap-4 rounded-md p-5" style={{ background: colours.bg, color: colours.ink }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
            {picture && <img src={picture} alt="" className="size-16 rounded-md bg-white object-contain p-1" />}
            <p className="wide text-2xl">{shop.name}</p>
          </div>
          <fieldset>
            <legend className="text-sm font-semibold">Colour</legend>
            <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-8">
              {Object.entries(BOARDS).map(([key, b]) => (
                <label key={key} className="group block text-center text-xs">
                  <input type="radio" name="board" value={key} className="sr-only" checked={board === key} onChange={() => setBoard(key as Board)} />
                  <span
                    className="grid h-12 place-content-center rounded-md group-has-checked:outline-3 group-has-checked:outline-offset-2 group-has-checked:outline-ink group-has-focus-visible:outline-3 group-has-focus-visible:outline-offset-2 group-has-focus-visible:outline-link"
                    style={{ background: b.bg, color: b.ink }}
                  >
                    {board === key && <Icon name="check" />}
                  </span>
                  <span className="mt-1.5 block">{b.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn btn-line has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-link">
              <Icon name="image" />
              {picture ? "Change logo" : "Add a logo"}
              <input type="file" name="picked" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
            </label>
            {picture && (
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  small.current = null;
                  setPreview(null);
                  setGone(true);
                }}
              >
                Remove logo
              </button>
            )}
            <span role="alert" className="text-sm font-semibold text-alarm">
              {problem || e.logo}
            </span>
          </div>
        </>
      )}
    </Section>
  );
}

/** Shrinks a logo to 256 pixels before it leaves the computer, so a 5 MB photo becomes about 20 KB. */
async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 256 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no picture"))), "image/png"));
}
