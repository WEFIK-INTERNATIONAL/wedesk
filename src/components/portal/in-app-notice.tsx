"use client";

import { useSyncExternalStore } from "react";
import { useWords } from "@/components/words";

// Payment and scanner apps show pages in a bare WebView where picking a file may do nothing.
const isInApp = () => /; wv\)|FBAN|FBAV|Instagram|Line\//.test(navigator.userAgent);
const never = () => () => {};

export function InAppNotice() {
  const { say } = useWords();
  const inApp = useSyncExternalStore(never, isInApp, () => false);
  if (!inApp) return null;
  const android = /Android/.test(navigator.userAgent);
  const { host, pathname, protocol } = window.location;
  const chrome = `intent://${host}${pathname}#Intent;scheme=${protocol.replace(":", "")};package=com.android.chrome;end`;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-pink-pale px-4 py-3 text-sm">
      <p className="min-w-0 flex-1 basis-52">{say("inapp_text")}</p>
      {android && (
        <a href={chrome} className="btn">
          {say("inapp_button")}
        </a>
      )}
    </div>
  );
}
