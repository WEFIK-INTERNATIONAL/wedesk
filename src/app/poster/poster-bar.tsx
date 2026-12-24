"use client";

import { Icon } from "@/components/icon";
import Link from "@/components/link";

export function PosterBar({ size }: { size: "a4" | "a5" }) {
  return (
    <div className="mx-auto mb-6 flex max-w-3xl flex-wrap items-center gap-2 px-4 print:hidden">
      <Link href="/dashboard/qr" className="btn btn-quiet mr-auto">
        <Icon name="back" />
        Back
      </Link>
      {(["a4", "a5"] as const).map((s) => (
        <Link key={s} href={`/poster?size=${s}`} aria-current={s === size ? "true" : undefined} className="btn btn-line aria-[current]:outline-3 aria-[current]:-outline-offset-3 aria-[current]:outline-ink">
          {s.toUpperCase()}
        </Link>
      ))}
      <button type="button" className="btn" onClick={() => print()}>
        <Icon name="print" />
        Print poster
      </button>
      <p className="w-full text-sm text-soft">In the print window choose {size.toUpperCase()} paper, no margins, and switch on background colours.</p>
    </div>
  );
}
