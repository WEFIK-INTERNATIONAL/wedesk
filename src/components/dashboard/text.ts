import type { JobView } from "@/lib/jobs";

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
