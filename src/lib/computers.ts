import { randomInt } from "node:crypto";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { digest, randomToken } from "./auth.ts";
import { computers, files, getDb, shops, type Computer, type Shop, type Tx } from "./db/index.ts";
import { resting, type Hours } from "./hours.ts";
import type { Printer, PrinterView, PrintNote, System } from "./printer.ts";

// The computer in the shop that the printers are connected to. It introduces itself, and an owner who is logged in
// has to accept it. Until then it can do nothing at all.

// Somebody reads the code on one screen and compares it on another: no 0 or O, no 1, I or L. 31 to the power of 8 is 40 bits.
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join("");

const unanswered = and(isNull(computers.shopId), gt(computers.createdAt, sql`now() - interval '15 minutes'`));

export async function introduce(input: { name: string; system?: System; version: string; printers: Printer[] }): Promise<{ key: string; code: string }> {
  const db = await getDb();
  const key = randomToken();
  const code = newCode();
  await db.insert(computers).values({ ...input, key: digest(key), code });
  return { key, code };
}

/** What the owner is asked to accept. null when it took too long or was already answered. */
export async function findRequest(code: string) {
  const db = await getDb();
  const [found] = await db.select({ name: computers.name, system: computers.system, printers: computers.printers }).from(computers).where(and(eq(computers.code, code), unanswered));
  return found ? { ...found, code } : null;
}

/** Takes the computer into the shop, in place of the one it had. The owner's choices stay as far as they fit. */
export async function acceptComputer(shopId: string, code: string): Promise<boolean> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    await tx.select({ id: shops.id }).from(shops).where(eq(shops.id, shopId)).for("update"); // two owners' phones at once
    const [next] = await tx.select().from(computers).where(and(eq(computers.code, code), unanswered)).for("update");
    if (!next) return false;
    const [old] = await tx.delete(computers).where(eq(computers.shopId, shopId)).returning();
    if (old) await giveUp(tx, shopId, "restarted");
    // Windows' own standard printer is the first one. A fax looks like a printer to Windows and never makes paper here.
    const paper = next.printers.filter((p) => !/fax/i.test(p.name));
    const same = (name: string | null | undefined) => next.printers.find((p) => p.name === name)?.name;
    await tx
      .update(computers)
      .set({
        shopId,
        code: null,
        bw: same(old?.bw) ?? (paper.find((p) => !p.color) ?? paper[0] ?? next.printers[0])?.name ?? null,
        color: same(old?.color) ?? paper.find((p) => p.color)?.name ?? null,
        auto: old?.auto ?? false,
        slip: old?.slip ?? false,
      })
      .where(eq(computers.id, next.id));
    return true;
  });
}

export async function refuseComputer(code: string) {
  const db = await getDb();
  await db.delete(computers).where(and(eq(computers.code, code), isNull(computers.shopId)));
}

export async function getComputer(shopId: string): Promise<Computer | null> {
  const db = await getDb();
  const [computer] = await db.select().from(computers).where(eq(computers.shopId, shopId));
  return computer ?? null;
}

export async function saveComputer(shopId: string, patch: Partial<Pick<Computer, "bw" | "color" | "auto" | "slip">>) {
  const db = await getDb();
  await db.update(computers).set(patch).where(eq(computers.shopId, shopId));
}

/** Ends its key at once, whether the owner disconnects it or its program is removed. */
export async function removeComputer(shopId: string) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(computers).where(eq(computers.shopId, shopId));
    await giveUp(tx, shopId, "stopped");
  });
}

/** Nobody will report on these files any more. */
async function giveUp(tx: Tx, shopId: string, note: PrintNote) {
  await tx
    .update(files)
    .set({ printState: "failed", printNote: note })
    .where(and(eq(files.shopId, shopId), inArray(files.printState, ["waiting", "printing", "stopping"])));
}

/** Who is asking for work. `shop` is null until it was accepted. */
export async function readComputer(key: string): Promise<{ computer: Computer; shop: Shop | null } | null> {
  const db = await getDb();
  const [row] = await db
    .select({ computer: computers, shop: shops })
    .from(computers)
    .leftJoin(shops, eq(shops.id, computers.shopId))
    .where(and(eq(computers.key, digest(key)), or(unanswered, sql`${computers.shopId} is not null`)));
  return row ?? null;
}

const MINUTE = 60_000;
export function printerView(computer: Computer, hours: Hours, now = new Date()): PrinterView {
  const find = (name: string | null) => computer.printers.find((p) => p.name === name) ?? null;
  // It asks once a minute, and while it may rest every five, or on a phone every 10 to 18. See lib/printing.ts.
  const slow = resting(hours, now) || resting(hours, new Date(now.getTime() - 20 * MINUTE));
  return { name: computer.name, system: computer.system, online: now.getTime() - computer.seenAt.getTime() < (slow ? 20 : 3) * MINUTE, bw: find(computer.bw), color: find(computer.color) };
}
