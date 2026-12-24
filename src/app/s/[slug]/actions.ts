"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { AppError, type ErrorCode } from "@/lib/errors";
import { limit, shopOr404 } from "@/lib/http";
import { requestService } from "@/lib/jobs";
import { tellShop } from "@/lib/push";
import * as valid from "@/lib/validate";

type Typed = { name: string; phone: string; note: string };
/** Carries back what was typed, so one wrong digit does not cost the customer the whole message. */
export type ServiceState = { error: ErrorCode | "phone" | "server"; typed: Typed } | null;

/** Works as a plain form post too, before or without JavaScript. */
export async function askForService(slug: string, serviceId: string, _: ServiceState, form: FormData): Promise<ServiceState> {
  const read = (field: string) => String(form.get(field) ?? "").slice(0, 1000);
  const typed: Typed = { name: read("name"), phone: read("phone"), note: read("note") };
  const input = valid.serviceRequest.safeParse(typed);
  if (!input.success) return { error: input.error.issues[0]?.path[0] === "phone" ? "phone" : "bad_input", typed };
  let token: string;
  try {
    const shop = await shopOr404(slug);
    await limit({ headers: await headers() }, `ask:${shop.id}`, 20, 600);
    ({ token } = await requestService(shop.id, valid.id.parse(serviceId), input.data));
    after(() => tellShop(shop.id));
  } catch (e) {
    if (e instanceof AppError) return { error: e.code, typed };
    console.error("Service request failed:", e);
    return { error: "server", typed };
  }
  redirect(`/s/${slug}/job/${token}?new=1`);
}
