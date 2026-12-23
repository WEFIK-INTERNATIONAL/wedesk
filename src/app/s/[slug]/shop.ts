import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import type { Say } from "@/components/words";
import { clock, openState, type Hours } from "@/lib/hours";
import { dictionaries, fill, LOCALE_COOKIE, pickLocale, type Dict } from "@/lib/i18n";
import { findShop } from "@/lib/shops";

/** The shop this address belongs to. Asked for by the layout and the page, read once. */
export const getShop = cache(async (slug: string) => (await findShop(slug)) ?? notFound());

export const getWords = cache(async (slug: string) => {
  const [shop, jar, head] = await Promise.all([getShop(slug), cookies(), headers()]);
  const locale = pickLocale(jar.get(LOCALE_COOKIE)?.value, head.get("accept-language"), shop.language);
  const dict: Dict = dictionaries[locale];
  const say: Say = (key, values) => (values ? fill(dict[key], values) : dict[key]);
  return { locale, dict, say };
});

export function openText(say: Say, hours: Hours): string | null {
  const s = openState(hours);
  if (s.state === "unknown") return null;
  if (s.state === "open") return say("open_until", { time: clock(s.until) });
  if (s.at === null || s.weekday === null) return say("closed_now");
  const time = clock(s.at);
  if (s.days === 0) return say("opens_today", { time });
  if (s.days === 1) return say("opens_tomorrow", { time });
  return say("opens_day", { time, day: say(`day_${s.weekday}` as keyof Dict) });
}
