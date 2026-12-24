import type { Metadata } from "next";
import { day, summary, time } from "@/components/dashboard/text";
import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { istDate, istDayRange } from "@/lib/hours";
import { listHistory, totals, type PaidFilter } from "@/lib/jobs";
import { formatMoney } from "@/lib/price";
import { requireShop } from "@/lib/session";
import { PAPER, shopLabel, type Status } from "@/lib/status";

export const metadata: Metadata = { title: "History" };

const DAY = 86_400_000;
const PAID = { cash: "Cash", upi: "UPI", other: "Other", due: "Not paid" } as const satisfies Record<PaidFilter, string>;
const CLOSED = ["completed", "cancelled", "expired"] as const satisfies Status[];
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
const pick = <T extends string>(v: string | undefined, allowed: readonly T[]) => allowed.find((a) => a === v);

export default async function HistoryPage({ searchParams }: PageProps<"/dashboard/history">) {
  const { shop } = await requireShop();
  const query = await searchParams;
  const today = istDate();
  const before = (days: number) => istDate(new Date(istDayRange(today)!.from.getTime() - days * DAY));

  // Anything that is not a real date falls back to today.
  const from = istDayRange(one(query.from) ?? "") ? one(query.from)! : today;
  const to = istDayRange(one(query.to) ?? "") ? one(query.to)! : from;
  const period = { from: istDayRange(from)!.from, to: istDayRange(to < from ? from : to)!.to };
  const q = one(query.q)?.trim().slice(0, 100) || undefined;
  const paid = pick(one(query.paid), Object.keys(PAID) as PaidFilter[]);
  const status = pick(one(query.status), CLOSED);

  const [jobs, sum] = await Promise.all([listHistory(shop.id, period, { q, paid, status }), totals(shop.id, period)]);
  const collected = sum.cash + sum.upi + sum.other;

  const link = (change: Record<string, string | undefined>) => {
    const all = { from, to, q, paid, status, ...change };
    return `/dashboard/history?${new URLSearchParams(Object.entries(all).filter((e): e is [string, string] => Boolean(e[1])))}`;
  };
  const spans = [
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: before(1), to: before(1) },
    { label: "7 days", from: before(6), to: today },
    { label: "30 days", from: before(29), to: today },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-2xl">History</h1>

      <div className="flex flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-[repeat(4,auto)] max-sm:gap-1.5">
        {spans.map((s) => (
          <Link
            key={s.label}
            href={link({ from: s.from, to: s.to })}
            aria-current={s.from === from && s.to === to ? "true" : undefined}
            className="btn btn-line aria-[current]:bg-ink aria-[current]:text-white max-sm:px-1 max-sm:text-sm"
          >
            {s.label}
          </Link>
        ))}
        <form className="flex items-end gap-2 max-sm:col-span-full max-sm:mt-1">
          <label className="max-sm:flex-1">
            <span className="sr-only">Choose a day</span>
            <input type="date" name="from" className="field" defaultValue={from} min={before(30)} max={today} />
          </label>
          <button className="btn btn-line">Show day</button>
        </form>
      </div>

      <section aria-label="Money" className="rounded-lg bg-white p-5">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="digits text-3xl">{formatMoney(collected)}</span>
          <span className="font-semibold">
            collected, {sum.done} {sum.done === 1 ? "job" : "jobs"} finished
          </span>
        </p>
        <ul className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(Object.keys(PAID) as PaidFilter[]).map((key) => (
            <li key={key}>
              <Link
                href={link({ paid: paid === key ? undefined : key })}
                aria-current={paid === key ? "true" : undefined}
                className={`block rounded-md px-4 py-3 hover:brightness-95 aria-[current]:outline-3 aria-[current]:outline-ink ${key === "due" && sum.due > 0 ? "bg-pink-pale" : "bg-counter"}`}
              >
                <span className="block text-sm">{PAID[key]}</span>
                <span className="figures block text-xl font-bold">{formatMoney(sum[key])}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-soft">Money counts on the day you received it, so cash here should match your drawer.</p>
      </section>

      <form className="flex flex-wrap gap-2" role="search">
        <input type="hidden" name="from" value={from} />
        <input type="hidden" name="to" value={to} />
        {paid && <input type="hidden" name="paid" value={paid} />}
        <input type="search" name="q" className="field w-auto min-w-0 flex-1 basis-56" defaultValue={q} placeholder="Number, file, customer or your note" aria-label="Search these jobs" />
        <select name="status" className="field w-auto" defaultValue={status ?? ""} aria-label="Status">
          <option value="">Every status</option>
          {CLOSED.map((s) => (
            <option key={s} value={s}>
              {shopLabel(s, "print")}
            </option>
          ))}
        </select>
        <button className="btn">
          <Icon name="search" />
          Search
        </button>
      </form>

      {jobs.length ? (
        <div className="overflow-hidden rounded-lg bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-soft">
              <tr className="[&>th]:px-3 [&>th]:py-3 [&>th]:font-semibold sm:[&>th]:px-4">
                <th>Number</th>
                <th>Job</th>
                <th className="hidden sm:table-cell">Finished</th>
                <th className="text-right">Money</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {jobs.map((job) => {
                const { title, detail } = summary(job);
                return (
                  <tr key={job.id} className="relative hover:bg-grey-pale [&>td]:px-3 [&>td]:py-3 sm:[&>td]:px-4">
                    <td>
                      {/* The link covers the whole row. */}
                      <Link href={`/dashboard?job=${job.id}`} className={`paper-${PAPER[job.status]} digits inline-block rounded-sm bg-(--paper) px-2 py-1.5 text-base after:absolute after:inset-0`}>
                        {job.code}
                      </Link>
                    </td>
                    <td className="w-full max-w-0">
                      <p className="truncate text-base font-semibold">{title}</p>
                      <p className="truncate text-soft">
                        {job.status !== "completed" && <span className="font-semibold text-ink sm:hidden">{shopLabel(job.status, job.kind)}. </span>}
                        {job.shopNote || detail}
                      </p>
                    </td>
                    <td className="hidden whitespace-nowrap sm:table-cell">
                      {job.status !== "completed" && <span className="block font-semibold">{shopLabel(job.status, job.kind)}</span>}
                      <span className="figures text-soft">{job.closedAt && (from === to ? time(job.closedAt) : `${day(job.closedAt)}, ${time(job.closedAt)}`)}</span>
                    </td>
                    <td className="figures text-right whitespace-nowrap">
                      <span className="block text-base font-semibold">{job.amount === null ? "" : formatMoney(job.amount)}</span>
                      <span className={job.paidBy ? "text-soft" : "font-semibold text-alarm"}>
                        {job.paidBy ? PAID[job.paidBy] : job.status === "completed" && job.amount ? "Not paid" : ""}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {jobs.length === 300 && <p className="border-t border-line p-4 text-sm">Showing the latest 300. Choose fewer days to see the rest. The totals above include every job.</p>}
        </div>
      ) : (
        <p className="rounded-lg bg-white p-8 text-center">{q || paid || status ? "No job matches this search." : "No jobs were finished on these days."}</p>
      )}

      <p className="text-sm text-soft">Jobs stay here for 30 days, then they are removed for good. The files inside them go much sooner.</p>
    </div>
  );
}
