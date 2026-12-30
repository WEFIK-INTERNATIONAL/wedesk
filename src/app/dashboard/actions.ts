"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { purgeJob } from "@/lib/cleanup";
import type { Shop } from "@/lib/db";
import { getJob, moveJob, saveBill, shopDeleteFiles, type JobDetail } from "@/lib/jobs";
import { printJob, stopJob } from "@/lib/printing";
import { isPushAddress, savePushAddress } from "@/lib/push";
import { requireShop } from "@/lib/session";
import { updateShop } from "@/lib/shops";
import * as valid from "@/lib/validate";
import { wakeShop } from "@/lib/wake";

// Server actions can be called by anyone who can send a request, so each one starts with
// requireShop() and works only inside that shop.

const status = z.enum(["received", "processing", "ready", "completed", "cancelled"]);
const paidBy = z.enum(["cash", "upi", "other"]).nullable();
type Bill = { amount: string; shopNote: string };

/** `moved` is false when somebody else changed the job first. The job that comes back is always current. */
export type JobAnswer = { moved: boolean; job: JobDetail | null; error?: string };

export async function changeStatus(jobId: string, from: string, to: string): Promise<JobAnswer> {
  const { shop } = await requireShop();
  const id = valid.id.parse(jobId);
  const moved = await moveJob(shop, id, status.parse(from), status.parse(to));
  if (moved && to === "cancelled") await stop(shop, id);
  return { moved, job: await getJob(shop.id, id) };
}

async function stop(shop: Shop, id: string) {
  await stopJob(shop, id);
  after(() => wakeShop(shop.id));
}

/** One click: the job, or one file of it, goes to the printers on the shop's computer. `moved` is false when nothing was sent. */
export async function printNow(jobId: string, fileId?: string): Promise<JobAnswer> {
  const { shop } = await requireShop();
  const id = valid.id.parse(jobId);
  const moved = await printJob(shop, id, fileId === undefined ? undefined : valid.id.parse(fileId));
  if (moved) after(() => wakeShop(shop.id));
  return { moved, job: await getJob(shop.id, id) };
}

export async function stopPrinting(jobId: string): Promise<JobAnswer> {
  const { shop } = await requireShop();
  const id = valid.id.parse(jobId);
  await stop(shop, id);
  return { moved: true, job: await getJob(shop.id, id) };
}

/** Takes the money, or notes that it is still owed, and closes the job in one step. */
export async function finishJob(jobId: string, from: string, bill: Bill, by: string | null): Promise<JobAnswer> {
  const { shop } = await requireShop();
  const id = valid.id.parse(jobId);
  const input = valid.billForm.safeParse(bill);
  if (!input.success) return { moved: false, job: await getJob(shop.id, id), error: input.error.issues[0]!.message };
  const moved = await moveJob(shop, id, status.parse(from), "completed", { ...input.data, paidBy: paidBy.parse(by) });
  return { moved, job: await getJob(shop.id, id) };
}

/** Saves price and note without closing. With `by`, also records a payment that came later. */
export async function updateBill(jobId: string, bill: Bill, by?: string): Promise<JobAnswer> {
  const { shop } = await requireShop();
  const id = valid.id.parse(jobId);
  const input = valid.billForm.safeParse(bill);
  if (!input.success) return { moved: false, job: await getJob(shop.id, id), error: input.error.issues[0]!.message };
  const moved = await saveBill(shop, id, { ...input.data, ...(by !== undefined && { paidBy: paidBy.parse(by) }) });
  return { moved, job: await getJob(shop.id, id) };
}

export async function deleteFiles(jobId: string, fileId?: string): Promise<JobAnswer> {
  const { shop } = await requireShop();
  const id = valid.id.parse(jobId);
  await shopDeleteFiles(shop.id, id, fileId === undefined ? undefined : valid.id.parse(fileId));
  after(() => purgeJob(id));
  return { moved: true, job: await getJob(shop.id, id) };
}

/** The two switches for a power cut, a jammed printer or an empty ink tank. */
export async function setSwitch(what: "paused" | "colorOn", on: boolean) {
  const { shop } = await requireShop();
  const key = z.enum(["paused", "colorOn"]).parse(what);
  await updateShop(shop.id, { [key]: z.boolean().parse(on) });
  revalidatePath("/dashboard", "layout");
}

/** Switches messages about new jobs on or off for the device in the owner's hand. */
export async function setMessages(address: string | null) {
  const { id } = await requireShop();
  await savePushAddress(id, z.string().refine(isPushAddress).nullable().parse(address));
}
