// What the server, the dashboard and the program on the shop's computer (printer/) agree on.
// Nothing here touches the database, so the browser can use it too.

/** The program that shops install. The version must be the one in printer/app/WeDeskPrinter.csproj, which a test checks. */
export const PROGRAM = { version: "1.0.0", file: "/WeDesk-Printer.exe" };
/** The same for a shop without a computer: an Android phone that prints straight to a printer in its Wi-Fi. `ready`: it is in public/, see next.config.ts. */
export const APP = { version: "1.0.0", file: "/WeDesk-Printer.apk", ready: process.env.ANDROID_APP === "ready" };

export const SYSTEMS = ["windows", "android"] as const;
export type System = (typeof SYSTEMS)[number];

/** What Windows says about a printer. `duplex`: it turns the paper over by itself. */
export type Printer = { name: string; color: boolean; duplex: boolean };

export const PRINT_STATES = ["waiting", "printing", "stopping", "done", "failed"] as const;
export type PrintState = (typeof PRINT_STATES)[number];
/** Asked for and not over yet. */
export const isPrinting = (s: PrintState | undefined) => s === "waiting" || s === "printing" || s === "stopping";

/** Why paper is not coming. While a file is still "printing", the first five can pass by themselves. */
export const PRINT_NOTES = ["paper", "offline", "jam", "door", "attention", "stopped", "restarted", "late", "no_printer", "one_side", "locked", "pages", "broken", "error"] as const;
export type PrintNote = (typeof PRINT_NOTES)[number];

/** The shop's computer, or the phone that does its work, as the dashboard sees it. The two printers are the ones the owner chose, if they are still there. */
export type PrinterView = { name: string; system: System; online: boolean; bw: Printer | null; color: Printer | null };

export type Obstacle = "locked" | "no_bw" | "no_color" | "one_side";
/** Why this file needs somebody's hands. null when one click is enough. */
export function obstacle(file: { locked: boolean; color: boolean; duplex: boolean }, to: Pick<PrinterView, "bw" | "color">): Obstacle | null {
  if (file.locked) return "locked";
  const printer = file.color ? to.color : to.bw;
  if (!printer) return file.color ? "no_color" : "no_bw";
  return file.duplex && !printer.duplex ? "one_side" : null;
}

/** When jobs print without a click: small ones only, and not into a growing pile that nobody collects. */
export const AUTO = { pages: 20, uncollected: 15 };
