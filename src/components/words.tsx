"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Dict, Locale } from "@/lib/i18n";
import { fill } from "@/lib/i18n/common";

// Only the chosen language is sent to the phone.
const Context = createContext<{ dict: Dict; locale: Locale } | null>(null);

export function Words({ dict, locale, children }: { dict: Dict; locale: Locale; children: ReactNode }) {
  return <Context value={{ dict, locale }}>{children}</Context>;
}

export type Say = (key: keyof Dict, values?: Record<string, string | number>) => string;

export function useWords(): { say: Say; locale: Locale } {
  const words = useContext(Context);
  if (!words) throw new Error("useWords needs <Words> above it");
  return { locale: words.locale, say: (key, values) => (values ? fill(words.dict[key], values) : words.dict[key]) };
}
