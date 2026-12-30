import type { JobView } from "@/lib/jobs";
import { isPrinting, type Obstacle, type PrinterView, type PrintNote } from "@/lib/printer";

type File = JobView["files"][number];

const IST = { timeZone: "Asia/Kolkata" } as const;
export const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { ...IST, hour: "numeric", minute: "2-digit" });
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { ...IST, day: "numeric", month: "short" });

/** "just now", "6 min", "3 h", "2 days" */
export function span(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h`;
  return `${Math.floor(min / 1440)} days`;
}

export const settings = (f: File) => [f.color ? "Colour" : "B&W", f.duplex ? "both sides" : "one side", f.copies > 1 && `${f.copies} copies`, f.range && `pages ${f.range}`].filter(Boolean).join(", ");

export function summary(job: JobView): { title: string; detail: string } {
  if (job.kind === "service") return { title: job.serviceName ?? "Service", detail: [job.customerName, job.note].filter(Boolean).join(": ") || "Asked for this service" };
  const [first, ...rest] = job.files;
  if (!first) return { title: "No files", detail: "" };
  const all = new Set(job.files.map(settings));
  return { title: rest.length ? `${first.name} + ${rest.length} more` : first.name, detail: all.size === 1 ? settings(first) : "Different settings for each file" };
}

// ---------------------------------------------------------------- printing

/** What is wrong, and what to do about it. */
export type Words = { title: string; advice: string };
const TROUBLE: Record<PrintNote, Words> = {
  paper: { title: "Out of paper", advice: "Put paper in. It goes on by itself." },
  offline: { title: "Printer not answering", advice: "Check that it is switched on and connected." },
  jam: { title: "Paper is stuck", advice: "Take it out. It goes on by itself." },
  door: { title: "Printer is open", advice: "Close it. It goes on by itself." },
  attention: { title: "Printer needs you", advice: "Look at its lights or its screen." },
  stopped: { title: "Stopped", advice: "Some pages may have come out." },
  restarted: { title: "Interrupted", advice: "WeDesk Printer was started again. Look what came out before you print it again." },
  late: { title: "Not printed", advice: "WeDesk Printer was off when you pressed Print." },
  no_printer: { title: "The printer is gone", advice: "It is no longer connected. Choose another one on the Printer page." },
  one_side: { title: "This printer prints one side only", advice: "Print it by hand and turn the paper over yourself." },
  locked: { title: "Needs a password", advice: "Open it with View. The customer has the password." },
  pages: { title: "More pages than expected", advice: "Print it again if that is right." },
  broken: { title: "This file cannot be printed", advice: "Open it with View. If you can see it there, print it from there." },
  error: { title: "Something went wrong", advice: "Print it again." },
};
/** These can pass by themselves while the file is still at the printer. */
const PASSING: PrintNote[] = ["paper", "offline", "jam", "door", "attention"];

/** null when there is nothing wrong with this file. */
export function trouble(file: File): Words | null {
  const print = file.print;
  if (!print?.note) return null;
  const words = TROUBLE[print.note];
  if (print.state !== "failed") return words;
  if (print.note === "pages") return { ...words, advice: `It has ${file.pages} pages. Print it again if that is right.` };
  return PASSING.includes(print.note) ? { title: givenUp(print.note), advice: "Print it again when that is fixed." } : words;
}
/** "Not printed: out of paper" */
export const givenUp = (note: PrintNote) => (PASSING.includes(note) ? `Not printed: ${TROUBLE[note].title.charAt(0).toLowerCase()}${TROUBLE[note].title.slice(1)}` : TROUBLE[note].title);

export type Progress = Words & { state: "none" | "busy" | "trouble" | "failed" | "done" };
/** How far the shop's own printer is with a job. */
export function progress(job: JobView): Progress {
  const files = job.files.filter((f) => !f.gone);
  const is = (state: string) => (f: File) => f.print?.state === state;
  const stuck = files.find((f) => is("printing")(f) && f.print!.note);
  if (stuck) return { state: "trouble", ...trouble(stuck)! };
  if (files.some((f) => isPrinting(f.print?.state))) {
    const at = files.findIndex((f) => is("printing")(f) || is("stopping")(f));
    return { state: "busy", advice: "", title: files.some(is("stopping")) ? "Stopping" : at < 0 ? "In line" : files.length > 1 ? `Printing ${at + 1} of ${files.length}` : "Printing" };
  }
  // Stopped before anything came out: as good as new.
  const failed = files.find((f) => is("failed")(f) && !(f.print!.note === "stopped" && job.status === "received"));
  if (failed) return { state: "failed", ...(trouble(failed) ?? TROUBLE.error) };
  return { state: files.length && files.every(is("done")) ? "done" : "none", title: "Printed", advice: "" };
}

/** Why a file cannot go to the shop's own printer. */
export const BY_HAND: Record<Obstacle, string> = {
  locked: "It may ask for a password, so print this one by hand.",
  no_bw: "No black and white printer is chosen on the Printer page. Print this one by hand.",
  no_color: "No colour printer is chosen on the Printer page. Print this one by hand.",
  one_side: "The printer cannot turn the paper over by itself. Print this one by hand.",
};

/** What to look at when WeDesk Printer does not answer. */
export const wakeUp = (p: Pick<PrinterView, "name" | "system">) => (p.system === "android" ? `${p.name} is not answering. Is WeDesk Printer open on that phone, and the phone in the shop's Wi-Fi?` : `${p.name} is not answering. Is that computer on and online?`);
/** Opens the app on an Android phone, from a page in its browser. */
export const OPEN_APP = "intent://open#Intent;scheme=wedeskprinter;package=in.wefik.wedesk.printer;end";

export const EVENTS: Record<string, string> = {
  received: "Received",
  processing: "Started",
  ready: "Ready",
  completed: "Finished",
  cancelled: "Cancelled by you",
  reopened: "Opened again",
  paid_cash: "Paid in cash",
  paid_upi: "Paid by UPI",
  paid_other: "Paid another way",
  customer_cancelled: "Cancelled by the customer",
  customer_deleted_files: "Customer deleted the files",
  shop_deleted_files: "You deleted files",
  files_deleted: "Files deleted automatically",
};
