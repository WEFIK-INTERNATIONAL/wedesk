import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/session";
import { computerCode } from "@/lib/validate";
import { LoginForm } from "../account-forms";

export const metadata: Metadata = { title: "Log in" };

/** ?printer= is the code of a computer or phone that wants to print. After the login the shop answers it. */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const given = await searchParams;
  const code = computerCode.safeParse(given.printer).data;
  if (await currentSession()) redirect(code ? `/dashboard/printer?code=${code}` : "/dashboard");
  return <LoginForm wasReset={"reset" in given} printer={code} />;
}
