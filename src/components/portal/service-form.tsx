"use client";

import { useActionState } from "react";
import { askForService } from "@/app/s/[slug]/actions";
import { useWords } from "@/components/words";
import type { Dict } from "@/lib/i18n";
import { MAX_NOTE } from "@/lib/limits";

export function ServiceForm({ slug, serviceId }: { slug: string; serviceId: string }) {
  const { say } = useWords();
  const [state, action, busy] = useActionState(askForService.bind(null, slug, serviceId), null);
  return (
    <form action={action} className="space-y-4 rounded-lg bg-yellow-pale p-5">
      <h2 className="text-lg">{say("need_service")}</h2>
      <label className="block">
        <span className="text-sm font-semibold">{say("your_name")}</span>
        <input name="name" className="field mt-1" maxLength={60} autoComplete="name" defaultValue={state?.typed.name} />
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{say("your_phone")}</span>
        <input name="phone" className="field mt-1" type="tel" inputMode="tel" maxLength={20} autoComplete="tel" defaultValue={state?.typed.phone} aria-describedby="phone-why" aria-invalid={state?.error === "phone"} />
        <span id="phone-why" className="mt-1 block text-sm text-soft">
          {say("phone_why")}
        </span>
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{say("message")}</span>
        <textarea name="note" className="field mt-1" rows={2} maxLength={MAX_NOTE} defaultValue={state?.typed.note} />
      </label>
      <p role="alert" className="font-semibold text-alarm empty:hidden">
        {state && say(`error_${state.error}` as keyof Dict)}
      </p>
      <button className="btn btn-big w-full" disabled={busy}>
        {say(busy ? "sending" : "get_number")}
      </button>
    </form>
  );
}
