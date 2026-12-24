"use client";

import { useState } from "react";
import Link from "@/components/link";
import { useWords, type Say } from "@/components/words";
import type { Service } from "@/lib/db";
import { formatMoney } from "@/lib/price";

type Item = Pick<Service, "id" | "name" | "category" | "govtFee" | "shopFee" | "feeFrom">;

export function priceText(say: Say, s: Pick<Item, "govtFee" | "shopFee" | "feeFrom">): string {
  if (s.govtFee === null && s.shopFee === null) return say("price_ask");
  const price = formatMoney((s.govtFee ?? 0) + (s.shopFee ?? 0));
  return s.feeFrom ? say("price_from", { price }) : price;
}

export function ServiceList({ slug, services }: { slug: string; services: Item[] }) {
  const { say } = useWords();
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase();
  const shown = words ? services.filter((s) => `${s.name} ${s.category}`.toLowerCase().includes(words)) : services;
  // Groups appear in the order the shop put its services in.
  const groups = [...new Set(shown.map((s) => s.category))];

  return (
    <div className="space-y-6">
      {services.length > 8 && (
        <input type="search" className="field" value={q} onChange={(e) => setQ(e.target.value)} aria-label={say("search_services")} placeholder={say("search_services")} />
      )}
      {!shown.length && <p>{say("no_match")}</p>}
      {groups.map((group) => (
        <div key={group}>
          {group && <h3 className="mb-1.5 text-sm font-semibold text-soft">{group}</h3>}
          <ul className="divide-y divide-line overflow-hidden rounded-lg bg-white">
            {shown
              .filter((s) => s.category === group)
              .map((s) => (
                <li key={s.id}>
                  <Link href={`/s/${slug}/services/${s.id}`} className="flex min-h-14 items-center justify-between gap-4 px-4 py-3 hover:bg-grey-pale">
                    <span className="font-semibold">{s.name}</span>
                    <span className="figures shrink-0 text-right">{priceText(say, s)}</span>
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
