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
        Print<span className="max-sm:sr-only"> poster</span>
      </button>
      <p className="w-full text-sm text-soft pointer-coarse:hidden">In the print window choose {size.toUpperCase()} paper, no margins, and switch on background colours.</p>
      <p className="hidden w-full text-sm text-soft pointer-coarse:block">In the print window choose {size.toUpperCase()} paper. No printer on this phone? Choose “Save as PDF” there and send the file to one.</p>
    </div>
  );
}
