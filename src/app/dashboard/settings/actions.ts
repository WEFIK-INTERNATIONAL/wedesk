"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { changePassword, endOtherSessions } from "@/lib/auth";
import { sniff } from "@/lib/files";
import type { Hours } from "@/lib/hours";
import { allow } from "@/lib/ratelimit";
import { requireShop, signOut } from "@/lib/session";
import { saveLogo, updateShop } from "@/lib/shops";
import * as valid from "@/lib/validate";

export type SettingsState = { errors: Record<string, string>; saved?: string } | null;

const saved = (text = "Saved."): SettingsState => {
  revalidatePath("/dashboard", "layout");
  return { errors: {}, saved: text };
};
const wrong = (error: z.ZodError): SettingsState => ({ errors: Object.fromEntries(error.issues.map((i) => [i.path.join(".") || "form", i.message]).reverse()) });

export async function saveShop(_: SettingsState, form: FormData): Promise<SettingsState> {
  const { shop } = await requireShop();
  const input = valid.shopForm.safeParse(Object.fromEntries(form));
  if (!input.success) return wrong(input.error);
  await updateShop(shop.id, input.data);
  return saved();
}

export async function saveLook(_: SettingsState, form: FormData): Promise<SettingsState> {
  const { shop } = await requireShop();
  const input = valid.boardForm.safeParse(Object.fromEntries(form));
  if (!input.success) return wrong(input.error);
  await updateShop(shop.id, input.data);
  const logo = form.get("logo");
  if (form.has("removeLogo")) await saveLogo(shop.id, null);
  else if (logo instanceof File && logo.size) {
    // The browser has already shrunk it. Anything bigger did not come from our form.
    if (logo.size > 200 * 1024) return { errors: { logo: "This picture is too large. Try another one." } };
    const bytes = new Uint8Array(await logo.arrayBuffer());
    const type = sniff(bytes);
    if (type !== "png" && type !== "jpg") return { errors: { logo: "Choose a JPG or PNG picture." } };
    await saveLogo(shop.id, { type, bytes });
  }
  return saved();
}

export async function saveHours(_: SettingsState, form: FormData): Promise<SettingsState> {
  const { shop } = await requireShop();
  const week = Array.from({ length: 7 }, (_, d) => (form.has(`on-${d}`) ? { open: form.get(`open-${d}`), close: form.get(`close-${d}`) } : null));
  const input = valid.hoursForm.safeParse(week);
  if (!input.success) return wrong(input.error);
  await updateShop(shop.id, { hours: input.data satisfies Hours });
  return saved();
}

export async function savePrices(_: SettingsState, form: FormData): Promise<SettingsState> {
  const { shop } = await requireShop();
  const input = valid.ratesForm.safeParse({ ...Object.fromEntries(form), colorOn: form.has("colorOn"), duplexOn: form.has("duplexOn") });
  if (!input.success) return wrong(input.error);
  await updateShop(shop.id, input.data);
  return saved();
}

export async function saveKeep(_: SettingsState, form: FormData): Promise<SettingsState> {
  const { shop } = await requireShop();
  const input = valid.keepForm.safeParse(Object.fromEntries(form));
  if (!input.success) return wrong(input.error);
  await updateShop(shop.id, input.data);
  return saved("Saved. It applies to jobs from now on.");
}

export async function savePassword(_: SettingsState, form: FormData): Promise<SettingsState> {
  const session = await requireShop();
  if (!(await allow(`password:${session.userId}`, 10, 900))) return { errors: { form: "Too many tries. Wait 15 minutes." } };
  const next = valid.newPassword.safeParse(form.get("next"));
  if (!next.success) return { errors: { next: next.error.issues[0]!.message } };
  if (!(await changePassword(session, String(form.get("current") ?? ""), next.data))) return { errors: { current: "This is not your current password." } };
  return saved("Password changed. Other devices are logged out.");
}

export async function logOutOthers() {
  const session = await requireShop();
  await endOtherSessions(session.userId, session.id);
  revalidatePath("/dashboard/settings");
}

export async function logOut() {
  await signOut();
  redirect("/login");
}
