"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { APP } from "@/lib/printer";
import { ASKED as MESSAGES } from "./this-phone";

const ASKED = "wedesk:asked-printer";

/** Asks once on each device to install WeDesk Printer, when the shop has seen its first job. On a phone after the question about messages. */
export function PrinterCard() {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    const phone = matchMedia("(pointer: coarse)").matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- known only in the browser
    setAsk(!localStorage.getItem(ASKED) && !(phone && !localStorage.getItem(MESSAGES)));
  }, []);
  if (!ask) return null;
  return (
    <section aria-label="Print with one press" className="animate-arrive rounded-lg bg-white p-4">
      <p className="flex gap-3">
        <Icon name="print" className="mt-0.5 size-6" />
        <span>
          <strong className="block">Print with one press</strong>
          Install WeDesk Printer on your Windows computer{APP.ready && " or Android phone"}. Then every job here gets a Print button, and no print window opens.
        </span>
      </p>
      <p className="mt-3 flex gap-2">
        <Link href="/dashboard/printer" className="btn flex-1">
          Install
        </Link>
        <button
          type="button"
          className="btn btn-line"
          onClick={() => {
            localStorage.setItem(ASKED, "1");
            setAsk(false);
          }}
        >
          Not now
        </button>
      </p>
    </section>
  );
}
