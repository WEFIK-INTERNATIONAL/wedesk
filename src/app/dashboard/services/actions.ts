"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireShop } from "@/lib/session";
import { addServices, deleteService, listServices, moveService, updateService } from "@/lib/shops";
import { TEMPLATES } from "@/lib/templates";
import * as valid from "@/lib/validate";

export type ServiceFormState = { errors: Record<string, string>; saved?: number } | null;

const refresh = () => revalidatePath("/dashboard/services");
const MOST = 100;
const FULL = { errors: { form: `A shop can list ${MOST} services.` } };

export async function saveService(id: string | null, _: ServiceFormState, form: FormData): Promise<ServiceFormState> {
  const { shop } = await requireShop();
  const input = valid.serviceForm.safeParse({ ...Object.fromEntries(form), feeFrom: form.has("feeFrom") });
  if (!input.success) return { errors: Object.fromEntries(input.error.issues.map((i) => [String(i.path[0]), i.message]).reverse()) };
  if (id) await updateService(shop.id, valid.id.parse(id), input.data);
  else {
    if ((await listServices(shop.id)).length >= MOST) return FULL;
    await addServices(shop.id, [input.data]);
  }
  refresh();
  return { errors: {}, saved: Date.now() };
}

/** Adds the ticked ready-made services together with the charges typed next to them. */
export async function addTemplates(_: ServiceFormState, form: FormData): Promise<ServiceFormState> {
  const { shop } = await requireShop();
  const ticked = new Set(form.getAll("pick"));
  const chosen = [];
  for (const { key, name, category, about, documents, duration, officialUrl } of TEMPLATES.filter((t) => ticked.has(t.key))) {
    const fees = valid.serviceForm.pick({ govtFee: true, shopFee: true }).safeParse({
      govtFee: form.get(`govt-${key}`) ?? "",
      shopFee: form.get(`shop-${key}`) ?? "",
    });
    if (!fees.success) return { errors: { form: `${name}: ${fees.error.issues[0]!.message}` } };
    chosen.push({ name, category, about, documents, duration, officialUrl, ...fees.data });
  }
  if (!chosen.length) return { errors: { form: "Tick at least one service." } };
  if ((await listServices(shop.id)).length + chosen.length > MOST) return FULL;
  await addServices(shop.id, chosen);
  refresh();
  return { errors: {}, saved: Date.now() };
}

export async function showService(id: string, active: boolean) {
  const { shop } = await requireShop();
  await updateService(shop.id, valid.id.parse(id), { active: z.boolean().parse(active) });
  refresh();
}

export async function removeService(id: string) {
  const { shop } = await requireShop();
  await deleteService(shop.id, valid.id.parse(id));
  refresh();
}

export async function shiftService(id: string, step: -1 | 1) {
  const { shop } = await requireShop();
  await moveService(shop.id, valid.id.parse(id), step === 1 ? 1 : -1);
  refresh();
}
