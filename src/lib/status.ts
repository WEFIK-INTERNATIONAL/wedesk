export const STATUSES = ["draft", "received", "processing", "ready", "completed", "cancelled", "expired"] as const;
export type Status = (typeof STATUSES)[number];
export type Kind = "print" | "service";

/** On the shop's list. Everything else is history. */
export const ACTIVE = ["received", "processing", "ready"] as const satisfies readonly Status[];
export const isActive = (s: Status) => (ACTIVE as readonly Status[]).includes(s);

/**
 * Status is a paper colour, like the coloured A4 a print shop keeps in stock.
 * Always shown together with words.
 */
export const PAPER = {
  draft: "white",
  received: "yellow",
  processing: "blue",
  ready: "green",
  completed: "grey",
  cancelled: "pink",
  expired: "pink",
} as const satisfies Record<Status, string>;

/** What the shop calls each status. Customers get their own words from the dictionary. */
export function shopLabel(status: Status, kind: Kind): string {
  switch (status) {
    case "received":
      return "New";
    case "processing":
      return kind === "print" ? "Printing" : "In progress";
    case "ready":
      return "Ready";
    case "completed":
      return "Done";
    case "cancelled":
      return "Cancelled";
    case "expired":
      return "Not collected";
    default:
      return "Uploading";
  }
}
