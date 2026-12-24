"use client";

import { useRouter } from "next/navigation";
import { useWords } from "@/components/words";
import type { Locale } from "@/lib/i18n";
import { LOCALE_COOKIE, LOCALE_NAMES } from "@/lib/i18n/common";

function keep(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

/** Each language in its own script, always in the same place, so nobody has to read English to leave it. */
export function LanguageSwitch() {
  const { locale, say } = useWords();
  const router = useRouter();
  return (
    <nav aria-label={say("language")} className="flex justify-end gap-2 bg-(--board) px-1.5 pt-1 text-(--board-ink)">
      {(Object.keys(LOCALE_NAMES) as Locale[]).map((l) => (
        <button
          key={l}
          lang={l}
          type="button"
          aria-pressed={l === locale}
          onClick={() => {
            keep(l);
            router.refresh();
          }}
          // System fonts here, or three letters would download a whole font.
          className="min-h-11 min-w-12 px-2.5 font-[system-ui] text-xs underline-offset-4 aria-pressed:font-bold aria-pressed:underline aria-pressed:decoration-2"
        >
          {LOCALE_NAMES[l]}
        </button>
      ))}
    </nav>
  );
}
