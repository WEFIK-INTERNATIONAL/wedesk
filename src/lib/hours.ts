// Every shop is in India, which has one time zone and no daylight saving.
const IST_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** "09:00" style times. null means closed that day. */
export type DayHours = { open: string; close: string } | null;
/** Seven entries, Monday first. An empty list means the shop has not set its hours. */
export type Hours = DayHours[];

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

function ist(now: Date) {
  const d = new Date(now.getTime() + IST_MS);
  return { day: (d.getUTCDay() + 6) % 7, minute: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

export type OpenState =
  | { state: "unknown" }
  | { state: "open"; until: string }
  /** `days` is 0 for later today, 1 for tomorrow. null when no day is open. */
  | { state: "closed"; days: number | null; at: string | null; weekday: number | null };

export function openState(hours: Hours, now = new Date()): OpenState {
  if (hours.length !== 7) return { state: "unknown" };
  const { day, minute } = ist(now);
  const today = hours[day];
  if (today && minute >= minutes(today.open) && minute < minutes(today.close)) {
    return { state: "open", until: today.close };
  }
  for (let ahead = 0; ahead <= 7; ahead++) {
    const weekday = (day + ahead) % 7;
    const h = hours[weekday];
    if (h && (ahead > 0 || minute < minutes(h.open))) {
      return { state: "closed", days: ahead, at: h.open, weekday };
    }
  }
  return { state: "closed", days: null, at: null, weekday: null };
}

const ANY_DAY: DayHours = { open: "07:00", close: "23:00" };
/** Nobody is expected at the counter: outside the shop's hours, or at night if it has not set any. */
export const asleep = (hours: Hours, now = new Date()) => openState(hours.length === 7 ? hours : Array<DayHours>(7).fill(ANY_DAY), now).state === "closed";

const HOUR_MS = 60 * 60 * 1000;
/**
 * The program that prints may rest. Not in the hour before opening and the one after closing: no shop is that exact, and
 * a phone that sleeps looks for work only every 10 to 18 minutes.
 */
export const resting = (hours: Hours, now = new Date()) => [-HOUR_MS, 0, HOUR_MS].every((ms) => asleep(hours, new Date(now.getTime() + ms)));

/** When the shop can next look at a job: now if it is open, otherwise its next opening. */
export function nextOpening(hours: Hours, now = new Date()): Date {
  const s = openState(hours, now);
  if (s.state !== "closed" || s.days === null || s.at === null) return now;
  return new Date(startOfDay(now).getTime() + s.days * DAY_MS + minutes(s.at) * 60_000);
}

function startOfDay(now: Date): Date {
  return new Date(Math.floor((now.getTime() + IST_MS) / DAY_MS) * DAY_MS - IST_MS);
}

/** Calendar date in India, "2026-12-23". */
export const istDate = (now = new Date()) => new Date(now.getTime() + IST_MS).toISOString().slice(0, 10);

/** Start and end of an Indian calendar day. null when the text is not a real date. */
export function istDayRange(date: string): { from: Date; to: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const from = new Date(`${date}T00:00:00+05:30`);
  if (Number.isNaN(from.getTime()) || istDate(from) !== date) return null;
  return { from, to: new Date(from.getTime() + DAY_MS) };
}

/** "21:00" -> "9:00 pm" */
export function clock(hhmm: string): string {
  const m = minutes(hhmm);
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
