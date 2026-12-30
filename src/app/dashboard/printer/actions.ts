"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { acceptComputer, getComputer, refuseComputer, removeComputer, saveComputer } from "@/lib/computers";
import { printTest } from "@/lib/printing";
import { allow } from "@/lib/ratelimit";
import { requireShop } from "@/lib/session";
import { computerCode } from "@/lib/validate";
import { wakeShop } from "@/lib/wake";

/** False when the code is wrong, used or too old. Whoever is accepted gets the customers' files from now on. */
export async function accept(code: string): Promise<boolean> {
  const { shop } = await requireShop();
  if (!(await allow(`accept:${shop.id}`, 30, 900))) return false;
  return acceptComputer(shop.id, computerCode.parse(code));
}

export async function refuse(code: string) {
  await requireShop();
  await refuseComputer(computerCode.parse(code));
}

export async function disconnect() {
  const { shop } = await requireShop();
  await removeComputer(shop.id);
  revalidatePath("/dashboard/printer");
}

const choice = z.object({ bw: z.string(), color: z.string().nullable(), auto: z.boolean(), slip: z.boolean() }).partial();
export async function choose(input: z.infer<typeof choice>) {
  const { shop } = await requireShop();
  const patch = choice.parse(input);
  const known = (await getComputer(shop.id))?.printers.map((p) => p.name) ?? [];
  if ([patch.bw, patch.color].every((name) => name == null || known.includes(name))) await saveComputer(shop.id, patch);
  revalidatePath("/dashboard/printer");
}

export async function testPage(which: "bw" | "color") {
  const { shop } = await requireShop();
  await printTest(shop.id, z.enum(["bw", "color"]).parse(which));
  after(() => wakeShop(shop.id));
  revalidatePath("/dashboard/printer");
}
