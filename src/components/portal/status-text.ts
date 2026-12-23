import type { Say } from "@/components/words";
import type { Dict } from "@/lib/i18n";
import type { Kind, Status } from "@/lib/status";

/** Print jobs and service requests move the same way but are spoken about differently. */
export function statusText(say: Say, kind: Kind, status: Status): string {
  if (status === "cancelled" || status === "expired") return say(`status_${status}`);
  return say(`${kind}_${status}` as keyof Dict);
}
