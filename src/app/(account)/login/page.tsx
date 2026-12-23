import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/session";
import { LoginForm } from "../account-forms";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await currentSession()) redirect("/dashboard");
  return <LoginForm wasReset={"reset" in (await searchParams)} />;
}
