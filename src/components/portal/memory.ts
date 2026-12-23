// Which jobs this phone has sent, newest first. Only private links are kept, nothing about the files.
// Storage can be missing or full (private tabs, in-app browsers), so every access may quietly fail.
const KEY = "wedesk:jobs";
type Entry = { slug: string; token: string };

function read(): Entry[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((e) => typeof e?.slug === "string" && typeof e?.token === "string") : [];
  } catch {
    return [];
  }
}
function write(list: Entry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 20)));
  } catch {}
}

export const recall = (slug: string) => read().filter((e) => e.slug === slug).map((e) => e.token);
export const forget = (slug: string, token: string) => write(read().filter((e) => e.slug !== slug || e.token !== token));
export const remember = (slug: string, token: string) => write([{ slug, token }, ...read().filter((e) => e.token !== token)]);
