// Money is whole paise everywhere. Rupees exist only in inputs and on screen.

/** `single` is per page. `double` is per sheet printed on both sides. */
export type Rate = { single: number | null; double: number | null };
export type Rates = { bw: Rate; color: Rate };
export const NO_RATES: Rates = { bw: { single: null, double: null }, color: { single: null, double: null } };

const rupees = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function formatMoney(paise: number): string {
  const whole = paise % 100 === 0;
  return `₹${whole ? rupees.format(paise / 100) : (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "24", "24.5", "₹1,200.50" -> paise. null when it is not an amount. */
export function parseMoney(input: string): number | null {
  const text = input.replace(/[₹,\s]/g, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

/**
 * Tidies what people type: "1 to 3 & 5", "1–3,5" -> "1-3, 5".
 * Returns null when it does not describe pages.
 */
export function parseRange(input: string): string | null {
  const text = input
    .toLowerCase()
    .replace(/\s*(?:to|–|—|-)\s*/g, "-")
    .replace(/\s*(?:and|&|;|,|\s)\s*/g, ",")
    .replace(/^,+|,+$/g, "")
    .replace(/,+/g, ",");
  if (!/^\d{1,4}(-\d{1,4})?(,\d{1,4}(-\d{1,4})?)*$/.test(text) || text.length > 80) return null;
  const parts = text.split(",").map((p) => p.split("-").map(Number));
  if (parts.some(([a = 0, b = a]) => a < 1 || b < a)) return null;
  return parts.map(([a, b]) => (b === undefined || b === a ? `${a}` : `${a}-${b}`)).join(", ");
}

/** How many different pages a tidy range covers, ignoring pages the file does not have. */
export function pagesInRange(range: string, total: number | null): number {
  const wanted = new Set<number>();
  for (const part of range.split(", ")) {
    const [a = 0, b = a] = part.split("-").map(Number);
    for (let p = a; p <= Math.min(b, total ?? b); p++) wanted.add(p);
  }
  return wanted.size;
}

export type PrintChoice = {
  pages: number | null;
  range: string | null;
  copies: number;
  color: boolean;
  duplex: boolean;
};

/** Rough price of one file, or null when a rate or the page count is unknown. */
export function estimate(rates: Rates, f: PrintChoice): number | null {
  if (f.pages === null && !f.range) return null;
  const pages = f.range ? pagesInRange(f.range, f.pages) : (f.pages ?? 0);
  if (pages === 0) return null;
  const rate = f.color ? rates.color : rates.bw;
  if (rate.single === null) return null;
  if (!f.duplex) return pages * rate.single * f.copies;
  // No both-sides price means the shop charges per page either way.
  const sheet = rate.double ?? rate.single * 2;
  return (Math.floor(pages / 2) * sheet + (pages % 2) * rate.single) * f.copies;
}

/** Total for a job, or null if any file cannot be priced. A partial total would mislead. */
export function estimateAll(rates: Rates, files: PrintChoice[]): number | null {
  let total = 0;
  for (const f of files) {
    const one = estimate(rates, f);
    if (one === null) return null;
    total += one;
  }
  return files.length ? total : null;
}
