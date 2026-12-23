import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { networkInterfaces } from "node:os";
import { createSession, endSession, readSession } from "./auth.ts";

const COOKIE = "wedesk_session";

/** Read once per request, however many components ask. */
export const currentSession = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? readSession(token) : null;
});

/**
 * Every dashboard page and every dashboard action starts with this. The shop always comes from the
 * session, never from the request, so there is no shop id for anyone to change.
 */
export async function requireShop() {
  const session = await currentSession();
  if (!session) redirect("/login");
  return session;
}

export async function signIn(userId: string) {
  const token = await createSession(userId, deviceName((await headers()).get("user-agent") ?? ""));
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: Boolean(process.env.APP_URL?.startsWith("https:")),
    path: "/",
    maxAge: 400 * 24 * 60 * 60, // the database decides when a session really ends
  });
}

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await endSession(token);
  jar.delete(COOKIE);
}

function deviceName(ua: string): string {
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const system = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return system ? `${browser} on ${system}` : browser;
}

/**
 * The address customers can reach, for the QR code and for emails. Live servers always use APP_URL:
 * taking it from the request would let a forged Host header put another site into a reset email.
 * On your own machine "localhost" becomes the Wi-Fi address, so a phone can scan the code and try it.
 */
export async function appUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  const host = (await headers()).get("host") ?? "localhost:3000";
  const [name = "", port] = host.split(":");
  if (name !== "localhost" && name !== "127.0.0.1") return `http://${host}`;
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((a) => a && a.family === "IPv4" && !a.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address));
  return `http://${lan?.address ?? name}${port ? `:${port}` : ""}`;
}
