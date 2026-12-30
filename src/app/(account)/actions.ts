"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { z } from "zod";
import { checkLogin, finishReset, register, startReset } from "@/lib/auth";
import { emailReady, sendResetLink } from "@/lib/email";
import { allow, caller } from "@/lib/ratelimit";
import { appUrl, signIn } from "@/lib/session";
import * as valid from "@/lib/validate";

/** What went wrong with each field. `form` is for the whole form. `values` keeps what they typed. */
export type FormState = { errors: Record<string, string>; values?: Record<string, string>; done?: boolean } | null;

const SLOW_DOWN = "Too many tries. Wait 15 minutes and try again.";

function problems(error: z.ZodError): Record<string, string> {
  return Object.fromEntries(error.issues.map((i) => [String(i.path[0] ?? "form"), i.message]).reverse());
}
/** Everything except the password, to fill the form in again. */
const typed = (form: FormData) => Object.fromEntries([...form].filter(([k, v]) => typeof v === "string" && k !== "password" && !k.startsWith("$"))) as Record<string, string>;

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const values = typed(form);
  const input = valid.loginForm.safeParse(Object.fromEntries(form));
  if (!input.success) return { errors: problems(input.error), values };
  const { email, password } = input.data;
  const who = caller(await headers());
  // Strict for one visitor on one account. The limit for an account from everywhere is loose on purpose:
  // a tight one would let a stranger lock the owner out by typing wrong passwords.
  const tries = [await allow(`login:${who}`, 30, 900), await allow(`login:${who}:${email}`, 10, 900), await allow(`login:${email}`, 200, 900)];
  if (tries.includes(false)) return { errors: { form: SLOW_DOWN }, values };
  const userId = await checkLogin(email, password);
  if (!userId) return { errors: { form: "That email and password do not match. Check both, or reset your password." }, values };
  await signIn(userId);
  const code = valid.computerCode.safeParse(form.get("printer")).data; // only a code, so this can never lead to another site
  redirect(code ? `/dashboard/printer?code=${code}` : "/dashboard");
}

export async function registerAction(_: FormState, form: FormData): Promise<FormState> {
  const values = typed(form);
  const input = valid.registerForm.safeParse(Object.fromEntries(form));
  if (!input.success) return { errors: problems(input.error), values };
  if (!(await allow(`register:${caller(await headers())}`, 10, 3600))) return { errors: { form: SLOW_DOWN }, values };
  const made = await register(input.data);
  if ("error" in made) {
    return made.error === "email_taken"
      ? { errors: { email: "This email already has a shop. Log in instead." }, values }
      : { errors: { slug: "Another shop already uses this link. Try adding your area." }, values };
  }
  await signIn(made.userId);
  redirect("/dashboard");
}

export async function forgotAction(_: FormState, form: FormData): Promise<FormState> {
  const values = typed(form);
  if (process.env.NODE_ENV === "production" && !emailReady()) {
    return { errors: { form: "This site cannot send email yet. Ask the people who run it for a reset link." }, values };
  }
  const input = valid.forgotForm.safeParse(Object.fromEntries(form));
  if (!input.success) return { errors: problems(input.error), values };
  const { email } = input.data;
  if (!(await allow(`forgot:${caller(await headers())}`, 10, 3600)) || !(await allow(`forgot:${email}`, 3, 3600))) return { errors: { form: SLOW_DOWN }, values };
  const base = await appUrl();
  // After the answer, and the same answer either way, so nobody can find out who has an account.
  after(async () => {
    try {
      const token = await startReset(email);
      if (token) await sendResetLink(email, `${base}/reset/${token}`);
    } catch (e) {
      console.error("Reset email failed:", e instanceof Error ? e.message : e);
    }
  });
  return { errors: {}, values, done: true };
}

export async function resetAction(token: string, _: FormState, form: FormData): Promise<FormState> {
  const password = valid.newPassword.safeParse(form.get("password"));
  if (!password.success) return { errors: { password: password.error.issues[0]!.message } };
  if (!(await finishReset(token, password.data))) return { errors: { form: "This link has expired or was already used. Ask for a new one." } };
  redirect("/login?reset=1");
}
