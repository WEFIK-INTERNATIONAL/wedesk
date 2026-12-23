import { bn } from "./bn.ts";
import { en } from "./en.ts";
import { hi } from "./hi.ts";

export { fill, LOCALE_COOKIE, LOCALE_NAMES } from "./common.ts";
export type Dict = Record<keyof typeof en, string>;
/** To add Odia: write or.ts, list it here and in LANGUAGES in validate.ts. The types find anything missing. */
export const dictionaries = { en, hi, bn } satisfies Record<string, Dict>;
export type Locale = keyof typeof dictionaries;

const isLocale = (v: string | undefined): v is Locale => v !== undefined && Object.hasOwn(dictionaries, v);

/**
 * The customer's own choice, then a phone set to Hindi or Bengali, then the shop's language.
 * A phone set to English says little here: most people never change it.
 */
export function pickLocale(chosen: string | undefined, acceptLanguage: string | null, shop: string): Locale {
  if (isLocale(chosen)) return chosen;
  const phone = acceptLanguage?.split(",")[0]?.split("-")[0]?.trim().toLowerCase();
  if (phone !== "en" && isLocale(phone)) return phone;
  return isLocale(shop) ? shop : "en";
}
