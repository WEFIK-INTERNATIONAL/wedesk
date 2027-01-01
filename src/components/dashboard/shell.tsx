"use client";

import { usePathname } from "next/navigation";
import { useEffect, useOptimistic, useTransition, type ReactNode } from "react";
import { setSwitch } from "@/app/dashboard/actions";
import { Icon, type IconName } from "@/components/icon";
import Link from "@/components/link";
import { Mark } from "@/components/logo";

const PAGES: { href: string; label: string; icon: IconName }[] = [
  { href: "/dashboard", label: "Jobs", icon: "list" },
  { href: "/dashboard/history", label: "History", icon: "history" },
  { href: "/dashboard/services", label: "Services", icon: "tag" },
  { href: "/dashboard/qr", label: "QR code", icon: "qr" },
  { href: "/dashboard/settings", label: "Settings", icon: "gear" },
];
const HELP = { href: "/help", label: "Help", icon: "help" } as const;

type Props = { shop: { name: string; slug: string; paused: boolean; colorOn: boolean; hasColor: boolean }; children: ReactNode };

export function Shell({ shop, children }: Props) {
  const path = usePathname();
  useEffect(() => void (document.documentElement.toggleAttribute("data-android", /Android/.test(navigator.userAgent))), []);
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="flex items-center gap-3 bg-(--board) px-4 py-0.5 text-(--board-ink) lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:items-stretch lg:gap-0 lg:bg-white lg:p-0 lg:text-ink">
        <p className="wide min-w-0 flex-1 truncate leading-tight lg:flex-none lg:bg-(--board) lg:px-5 lg:py-6 lg:text-lg lg:leading-tight lg:whitespace-normal lg:text-(--board-ink)">{shop.name}</p>
        <nav aria-label="Main" className="hidden px-3 py-4 lg:block">
          <ul className="space-y-1">
            {[...PAGES, HELP].map((p) => (
              <li key={p.href}>
                <NavLink page={p} here={path === p.href} />
              </li>
            ))}
          </ul>
        </nav>
        {/* On a phone the bar at the bottom is full, so help stands at the top. */}
        <Link href={HELP.href} aria-label={HELP.label} className="-mr-1 grid size-11 shrink-0 place-content-center rounded-md lg:hidden">
          <Icon name={HELP.icon} className="size-6" />
        </Link>
        <Intake shop={shop} />
        <p className="mt-auto hidden items-center gap-2 p-5 text-xs text-soft lg:flex">
          <Mark className="size-5" /> WeDesk
        </p>
      </aside>

      <main className="min-w-0 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">{children}</main>

      <nav aria-label="Main" className="dock z-20 lg:hidden">
        <ul className="grid grid-cols-5">
          {PAGES.map((p) => (
            <li key={p.href}>
              <Link href={p.href} aria-current={path === p.href ? "page" : undefined} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs short:min-h-11 short:flex-row short:gap-1.5 text-soft aria-[current]:font-bold aria-[current]:text-ink">
                <Icon name={p.icon} className="size-6" />
                {p.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function NavLink({ page, here }: { page: (typeof PAGES)[number] | typeof HELP; here: boolean }) {
  return (
    <Link href={page.href} aria-current={here ? "page" : undefined} className="flex min-h-11 items-center gap-3 rounded-md px-3 font-medium hover:bg-counter aria-[current]:bg-ink aria-[current]:font-semibold aria-[current]:text-white">
      <Icon name={page.icon} />
      {page.label}
    </Link>
  );
}

/** Always in reach: the power went, the printer jammed, the colour ink is empty. */
function Intake({ shop }: { shop: Props["shop"] }) {
  const [, start] = useTransition();
  const [state, show] = useOptimistic({ paused: shop.paused, colorOn: shop.colorOn });
  const set = (what: "paused" | "colorOn", on: boolean) =>
    start(async () => {
      show({ ...state, [what]: on });
      await setSwitch(what, on);
    });
  return (
    <div className="flex items-center gap-4 lg:block lg:border-t lg:border-line lg:px-5 lg:py-4">
      <label className="flex min-h-11 items-center justify-between gap-2.5 text-sm font-semibold">
        <span>
          <span className="lg:hidden">{state.paused ? "Paused" : "Open"}</span>
          <span className="hidden lg:inline">Take new jobs</span>
        </span>
        <input type="checkbox" className="switch" checked={!state.paused} onChange={(e) => set("paused", !e.target.checked)} aria-label="Take new jobs" />
      </label>
      {(shop.hasColor || !state.colorOn) && (
        <label className="hidden min-h-11 items-center justify-between gap-2.5 text-sm font-semibold lg:flex">
          Offer colour prints
          <input type="checkbox" className="switch" checked={state.colorOn} onChange={(e) => set("colorOn", e.target.checked)} />
        </label>
      )}
      {state.paused && <p className="hidden rounded-md bg-pink-pale p-3 text-sm lg:mt-2 lg:block">Customers see that you are not taking new jobs. Work already sent stays in your list.</p>}
    </div>
  );
}
