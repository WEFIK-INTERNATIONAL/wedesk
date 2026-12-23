import type { Locale } from "./index.ts";

// Apart from index.ts so that browser code can use these without carrying every language along.
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", hi: "हिन्दी", bn: "বাংলা" };
export const LOCALE_COOKIE = "wedesk_lang";

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
