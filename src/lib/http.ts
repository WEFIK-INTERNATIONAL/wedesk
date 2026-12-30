import { after } from "next/server";
import { ZodError } from "zod";
import { cleanup } from "./cleanup.ts";
import { readComputer } from "./computers.ts";
import { AppError, type ErrorCode } from "./errors.ts";
import { allow, caller } from "./ratelimit.ts";
import { findShop } from "./shops.ts";

const refuse = (error: ErrorCode | "server", status: number) => Response.json({ error }, { status });

/** Runs a route and turns anything thrown into a code the page can put into the customer's language. */
export async function respond(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof AppError) return refuse(e.code, e.status);
    if (e instanceof ZodError || e instanceof SyntaxError) return refuse("bad_input", 400);
    console.error("Request failed:", e);
    return refuse("server", 500);
  }
}

export async function shopOr404(slug: string) {
  const shop = await findShop(slug);
  if (!shop) throw new AppError("not_found", 404);
  return shop;
}

/** The shop's computer that sent this, by the key it was given. null when that key is no longer good. */
export async function askingComputer(req: { headers: Headers }) {
  const key = /^Bearer ([\w-]{20,64})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  return key ? readComputer(key) : null;
}

/**
 * Per shop as well as per caller: a whole shop often sits behind one Wi-Fi address,
 * so these are generous for people and still tight for scripts.
 */
export async function limit(req: { headers: Headers }, what: string, max: number, seconds: number) {
  if (!(await allow(`${what}:${caller(req.headers)}`, max, seconds))) throw new AppError("rate_limited", 429);
}

let swept = 0;
/**
 * Ordinary traffic also cleans up, at most once in five minutes, so files still go on time if the
 * scheduled job is late or was never set up. The scheduled job is what covers quiet hours.
 * It never fails the request it rides on: a customer's upload matters more than the sweep.
 */
export async function sweepSometimes() {
  if (Date.now() - swept < 300_000) return; // spares the database the same question every few seconds
  swept = Date.now();
  try {
    if (await allow("sweep", 1, 300)) after(() => cleanup().catch((e) => console.error("Cleanup failed:", e)));
  } catch (e) {
    console.error("Could not schedule cleanup:", e);
  }
}
