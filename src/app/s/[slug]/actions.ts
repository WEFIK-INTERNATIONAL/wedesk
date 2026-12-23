"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppError, type ErrorCode } from "@/lib/errors";
import { limit, shopOr404 } from "@/lib/http";
import { requestService } from "@/lib/jobs";
import * as valid from "@/lib/validate";

export type ServiceState = { error: ErrorCode | "phone" | "server" } | null;

/** Works as a plain form post too, before or without JavaScript. */
export async function askForService(slug: string, serviceId: string, _: ServiceState, form: FormData): Promise<ServiceState> {
  const input = valid.serviceRequest.safeParse({ name: form.get("name"), phone: form.get("phone"), note: form.get("note") });
  if (!input.success) return { error: input.error.issues[0]?.path[0] === "phone" ? "phone" : "bad_input" };
  let token: string;
  try {
    const shop = await shopOr404(slug);
    await limit({ headers: await headers() }, `ask:${shop.id}`, 20, 600);
    ({ token } = await requestService(shop.id, valid.id.parse(serviceId), input.data));
  } catch (e) {
    if (e instanceof AppError) return { error: e.code };
    console.error("Service request failed:", e);
    return { error: "server" };
  }
  redirect(`/s/${slug}/job/${token}?new=1`);
}
