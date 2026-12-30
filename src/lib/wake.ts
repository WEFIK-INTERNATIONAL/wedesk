import { createHmac } from "node:crypto";
import { getComputer } from "./computers.ts";
import { appSecret } from "./env.ts";

// Tells the shop's computer to ask for work now and not in a minute. It holds one connection to Supabase Realtime and
// listens on a channel whose name nobody can guess. The message is empty: whoever heard it would learn nothing.
// Without SUPABASE_PUBLISHABLE_KEY nothing breaks. The computer then asks every few seconds, which uses up the free plan.

/** The key goes to the shop's computer, so only the kind that is made for everybody's eyes is ever used. */
function publicKey(): string | null {
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  if (/^sb_publishable_[\w-]+$/.test(key)) return key;
  try {
    return JSON.parse(Buffer.from(key.split(".")[1] ?? "", "base64url").toString()).role === "anon" ? key : null; // the older kind
  } catch {
    return null;
  }
}

/** REALTIME_URL is for tests. Otherwise the address follows from the one of the file storage. */
function server(): string | null {
  if (process.env.REALTIME_URL) return process.env.REALTIME_URL.replace(/\/+$/, "");
  const project = /^([a-z0-9]+)\.(?:storage\.)?supabase\.co$/.exec(URL.parse(process.env.S3_ENDPOINT ?? "")?.hostname ?? "")?.[1];
  return project ? `https://${project}.supabase.co` : null;
}

const channel = (computerId: string) => `printer-${createHmac("sha256", appSecret()).update(`printer ${computerId}`).digest("base64url")}`;

/** Where the program listens. null when it has to ask by itself. */
export function listenAt(computerId: string): { url: string; topic: string } | null {
  const [base, key] = [server(), publicKey()];
  if (!base || !key) return null;
  return { url: `${base.replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${encodeURIComponent(key)}&vsn=1.0.0`, topic: `realtime:${channel(computerId)}` };
}

async function say(topic: string): Promise<number | null> {
  const [base, key] = [server(), publicKey()];
  if (!base || !key) return null;
  const res = await fetch(`${base}/realtime/v1/api/broadcast`, {
    method: "POST",
    headers: { apikey: key, "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ topic, event: "look", payload: {} }] }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  return res?.status ?? 0;
}

/** Called after the shop has its answer, and never fails it: the computer also asks by itself. */
export async function wakeShop(shopId: string) {
  try {
    const computer = await getComputer(shopId);
    const status = computer && (await say(channel(computer.id)));
    if (status !== null && !(status >= 200 && status < 300)) console.error("The shop's computer could not be woken:", status || "no answer");
  } catch (e) {
    console.error("The shop's computer could not be woken:", e);
  }
}

/** For /api/health. An outage at Supabase is not reported, because printing goes on without it. */
export async function wakeProblem(): Promise<string | null> {
  if (!process.env.SUPABASE_PUBLISHABLE_KEY) return null;
  if (!publicKey()) return "SUPABASE_PUBLISHABLE_KEY must be the publishable key, which starts with sb_publishable_. Never put a secret key there.";
  const status = await say("health");
  return status === 401 || status === 403 ? "SUPABASE_PUBLISHABLE_KEY is not accepted. Copy it again from the same Supabase project." : null;
}
