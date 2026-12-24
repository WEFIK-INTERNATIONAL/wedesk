"use client";

import { startTransition, useActionState, useEffect, useOptimistic, useRef, useState, useTransition, type ComponentProps } from "react";
import { addTemplates, removeService, saveService, shiftService, showService } from "@/app/dashboard/services/actions";
import { Field, FormNote } from "@/components/form";
import { Icon } from "@/components/icon";
import type { Service } from "@/lib/db";
import { formatMoney } from "@/lib/price";
import { TEMPLATES } from "@/lib/templates";

export function Services({ slug, services }: { slug: string; services: Service[] }) {
  // The number gives the form a clean start every time it opens.
  const [editing, setEditing] = useState<{ service: Service | null; opened: number } | null>(null);
  const [picking, setPicking] = useState(services.length === 0);
  const edit = (service: Service | null) => setEditing((last) => ({ service, opened: (last?.opened ?? 0) + 1 }));
  const categories = [...new Set([...services, ...TEMPLATES].map((s) => s.category).filter(Boolean))];

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-2">
        <h1 className="mr-auto text-2xl max-sm:col-span-full max-sm:mb-1">Services</h1>
        <button type="button" className="btn btn-line max-sm:px-2" onClick={() => setPicking(!picking)} aria-expanded={picking}>
          <Icon name="list" className="size-5 max-sm:hidden" />
          Ready-made list
        </button>
        <button type="button" className="btn" onClick={() => edit(null)}>
          <Icon name="plus" />
          New service
        </button>
      </div>

      {picking && <Picker have={services.map((s) => s.name)} onDone={() => setPicking(false)} />}

      {services.length > 0 && (
        <>
          <p className="text-sm text-soft">
            Customers see these on{" "}
            <a className="link" href={`/s/${slug}`} target="_blank">
              your shop page
            </a>
            , in this order.
          </p>
          <ul className="divide-y divide-line overflow-hidden rounded-lg bg-white">
            {services.map((s, i) => (
              <Row key={s.id} service={s} first={i === 0} last={i === services.length - 1} onEdit={() => edit(s)} />
            ))}
          </ul>
        </>
      )}

      {editing && <Editor key={editing.opened} service={editing.service} categories={categories} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Row({ service: s, first, last, onEdit }: { service: Service; first: boolean; last: boolean; onEdit: () => void }) {
  const [busy, start] = useTransition();
  const [active, show] = useOptimistic(s.active);
  const box = useRef<HTMLDialogElement>(null);
  const priced = s.govtFee !== null || s.shopFee !== null;
  return (
    <li className={`flex flex-wrap items-center gap-x-3 gap-y-2 p-3 pl-4 ${active ? "" : "bg-grey-pale"}`}>
      <button type="button" className="min-w-0 flex-1 basis-48 text-left" onClick={onEdit}>
        <span className={`block truncate font-semibold ${active ? "" : "text-soft"}`}>{s.name}</span>
        <span className="figures block text-sm text-soft">
          {priced ? (
            <>
              {s.govtFee !== null && `Government fee ${formatMoney(s.govtFee)}, `}
              {s.shopFee === null ? "your charge is missing" : `your charge ${s.feeFrom ? "from " : ""}${formatMoney(s.shopFee)}`}
            </>
          ) : (
            <span className="font-semibold text-alarm">Add your charge</span>
          )}
        </span>
      </button>
      <div className="flex items-center">
        <label className="mr-2 flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="switch"
            checked={active}
            aria-label={`Show ${s.name} to customers`}
            onChange={(e) => {
              const on = e.target.checked;
              start(async () => {
                show(on);
                await showService(s.id, on);
              });
            }}
          />
          <span className="w-12 max-[359px]:hidden">{active ? "Shown" : "Hidden"}</span>
        </label>
        <button type="button" className="btn btn-quiet min-w-11 px-0" aria-label={`Move ${s.name} up`} disabled={first || busy} onClick={() => start(() => shiftService(s.id, -1))}>
          <Icon name="up" />
        </button>
        <button type="button" className="btn btn-quiet min-w-11 px-0" aria-label={`Move ${s.name} down`} disabled={last || busy} onClick={() => start(() => shiftService(s.id, 1))}>
          <Icon name="down" />
        </button>
        <button type="button" className="btn btn-quiet min-w-11 px-0" aria-label={`Edit ${s.name}`} onClick={onEdit}>
          <Icon name="edit" />
        </button>
        <button type="button" className="btn btn-quiet min-w-11 px-0" aria-label={`Delete ${s.name}`} onClick={() => box.current?.showModal()}>
          <Icon name="trash" />
        </button>
      </div>
      <dialog ref={box} className="w-[min(26rem,calc(100vw-2rem))] rounded-lg p-6" aria-label={`Delete ${s.name}`}>
        <p className="text-lg font-semibold">Delete “{s.name}”?</p>
        <p className="mt-1 text-sm">To take it off your page for a while, hide it instead.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn btn-line" onClick={() => box.current?.close()}>
            Keep it
          </button>
          <button
            type="button"
            className="btn btn-alarm"
            onClick={() => {
              box.current?.close();
              start(() => removeService(s.id));
            }}
          >
            Delete service
          </button>
        </div>
      </dialog>
    </li>
  );
}

function Picker({ have, onDone }: { have: string[]; onDone: () => void }) {
  const [state, action, busy] = useActionState(addTemplates, null);
  useEffect(() => {
    if (state?.saved) onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per save
  }, [state]);
  const groups = [...new Set(TEMPLATES.map((t) => t.category))];
  return (
    // onSubmit instead of action, so a wrong amount does not untick everything.
    <form
      className="animate-arrive rounded-lg bg-white p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <h2 className="text-lg">Tick what you offer and type your charge</h2>
      <p className="mt-1 text-sm">
        The papers customers must bring are filled in for you. Rules change, so check each list before you rely on it. Look up government fees on the official website.
      </p>
      <div className="mt-4 space-y-6">
        {groups.map((group) => (
          <fieldset key={group}>
            <legend className="text-sm font-semibold text-soft">{group}</legend>
            <ul className="mt-1 divide-y divide-line">
              {TEMPLATES.filter((t) => t.category === group).map((t) => {
                const added = have.includes(t.name);
                return (
                  <li key={t.key} className="group grid items-center gap-x-4 gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <label className={`flex min-h-11 items-center gap-3 ${added ? "text-soft" : "font-semibold"}`}>
                      <input type="checkbox" name="pick" value={t.key} className="size-5 shrink-0 accent-ink" disabled={added} />
                      <span>
                        {t.name}
                        {added && " (already in your list)"}
                      </span>
                    </label>
                    {!added && (
                      <span className="hidden gap-2 pl-8 group-has-checked:flex sm:pl-0">
                        {t.officialUrl && <Money name={`govt-${t.key}`} label="Government fee ₹" />}
                        <Money name={`shop-${t.key}`} label="Your charge ₹" />
                      </span>
                    )}
                    {t.tip && <p className="hidden pl-8 text-sm text-soft group-has-checked:block sm:col-span-2">{t.tip}</p>}
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ))}
      </div>
      <div className="sticky bottom-14 mt-5 flex flex-wrap items-center gap-2 border-t border-line bg-white pt-4 pb-2 lg:bottom-0">
        <button className="btn" disabled={busy}>
          {busy ? "Adding…" : "Add ticked services"}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onDone}>
          Close
        </button>
        <FormNote error={state?.errors.form} />
      </div>
    </form>
  );
}

function Money({ name, label }: { name: string; label: string }) {
  return (
    <label className="block w-32 text-xs text-soft">
      {label}
      <input name={name} className="field figures mt-0.5 min-h-10 text-base text-ink" inputMode="decimal" autoComplete="off" />
    </label>
  );
}

function Editor({ service: s, categories, onClose }: { service: Service | null; categories: string[]; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [state, action, busy] = useActionState(saveService.bind(null, s?.id ?? null), null);
  const e = state?.errors ?? {};
  const rupees = (paise: number | null | undefined) => (paise == null ? "" : String(paise / 100));
  useEffect(() => box.current?.showModal(), []);
  useEffect(() => {
    if (state?.saved) box.current?.close();
  }, [state]);

  return (
    <dialog ref={box} onClose={onClose} className="max-h-[calc(100dvh-2rem)] w-[min(40rem,calc(100vw-2rem))] rounded-lg p-0 max-sm:m-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:rounded-none" aria-labelledby="editor-title">
      <form
        className="space-y-5 p-6 max-sm:px-4 max-sm:pb-0"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          startTransition(() => action(data));
        }}
      >
        <h2 id="editor-title" className="text-xl">
          {s ? "Edit service" : "New service"}
        </h2>
        <FormNote error={e.form} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Name" name="name" required maxLength={80} defaultValue={s?.name} error={e.name} />
          <Field label="Group" name="category" list="categories" maxLength={40} defaultValue={s?.category} error={e.category} hint="Services in one group appear together." />
          <datalist id="categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <Area label="What you do for the customer" name="about" rows={2} maxLength={500} defaultValue={s?.about} error={e.about} />
        <Area label="What to bring" name="documents" rows={5} defaultValue={s?.documents.join("\n")} error={e.documents} hint="One on each line." />
        <fieldset className="rounded-md bg-counter p-4">
          <legend className="sr-only">Charges</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Government fee, ₹" name="govtFee" inputMode="decimal" autoComplete="off" defaultValue={rupees(s?.govtFee)} error={e.govtFee} hint="Leave empty if there is none." />
            <Field label="Your charge, ₹" name="shopFee" inputMode="decimal" autoComplete="off" defaultValue={rupees(s?.shopFee)} error={e.shopFee} />
          </div>
          <label className="mt-3 flex min-h-11 items-center gap-3 text-sm font-semibold">
            <input type="checkbox" name="feeFrom" className="size-5 accent-ink" defaultChecked={s?.feeFrom} />
            Your charge can be higher. Show it as “from”.
          </label>
          <p className="text-sm">Customers always see the two amounts separately.</p>
        </fieldset>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="How long it takes" name="duration" maxLength={60} defaultValue={s?.duration} error={e.duration} />
          <Field label="Official website" name="officialUrl" type="url" placeholder="https://" defaultValue={s?.officialUrl} error={e.officialUrl} hint="Only .gov.in and .nic.in links are shown as official." />
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-2 max-sm:sticky max-sm:bottom-0 max-sm:-mx-4 max-sm:grid max-sm:grid-cols-2 max-sm:border-t max-sm:border-line max-sm:bg-white max-sm:px-4 max-sm:pt-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button type="button" className="btn btn-line" onClick={() => box.current?.close()}>
            <span className="sm:hidden">Close</span>
            <span className="max-sm:hidden">Close without saving</span>
          </button>
          <button className="btn" disabled={busy}>
            {busy ? "Saving…" : "Save service"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function Area({ label, error, hint, ...area }: ComponentProps<"textarea"> & { label: string; error?: string; hint?: string }) {
  return (
    <div>
      <label htmlFor={area.name} className="block text-sm font-semibold">
        {label}
      </label>
      <textarea id={area.name} className="field mt-1" aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${area.name}-help` : undefined} {...area} />
      {(error || hint) && (
        <p id={`${area.name}-help`} className={`mt-1 text-sm ${error ? "font-semibold text-alarm" : "text-soft"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
