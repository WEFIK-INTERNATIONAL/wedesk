"use client";

import { useState, type FormEvent } from "react";
import { useWords } from "@/components/words";
import type { Dict } from "@/lib/i18n";
import { PAPER, type Kind, type Status } from "@/lib/status";
import { statusText } from "./status-text";

type Found = { kind: Kind; status: Status } | null;

export function TrackForm({ slug }: { slug: string }) {
  const { say } = useWords();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{ code: string; job: Found } | { error: string } | null>(null);

  async function check(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`/api/s/${slug}/track`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
      const body = await res.json();
      setAnswer(res.ok ? { code, job: body.job } : { error: body.error });
    } catch {
      setAnswer({ error: "network" });
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto w-full max-w-md px-4 pt-6">
      <form onSubmit={check} className="space-y-4">
        <label className="block">
          <span className="font-semibold">{say("check_hint")}</span>
          <input
            className="field digits mt-2 h-24 px-0 text-center text-4xl tracking-[0.12em]"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            required
            pattern="[0-9]{4}"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
        </label>
        <button className="btn btn-big w-full" disabled={busy || code.length !== 4}>
          {say("check")}
        </button>
      </form>
      <div role="status" className="mt-6">
        {answer &&
          ("error" in answer ? (
            <p className="rounded-lg bg-pink-pale p-5 font-semibold">{say(`error_${answer.error}` as keyof Dict)}</p>
          ) : answer.job ? (
            <p className={`paper-${PAPER[answer.job.status]} slip flex animate-arrive`}>
              <span className="stub-left digits flex items-center bg-(--paper) px-5 py-6 text-2xl">{answer.code}</span>
              <span className="stub-right flex flex-1 items-center bg-white px-4 text-lg font-bold">{statusText(say, answer.job.kind, answer.job.status)}</span>
            </p>
          ) : (
            <p className="rounded-lg bg-white p-5">{say("check_none")}</p>
          ))}
      </div>
    </main>
  );
}
