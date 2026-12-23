import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { appUrl, currentSession } from "@/lib/session";
import { RegisterForm } from "../account-forms";

export const metadata: Metadata = { title: "Open your shop" };

export default async function RegisterPage() {
  if (await currentSession()) redirect("/dashboard");
  return <RegisterForm base={(await appUrl()).replace(/^https?:\/\//, "")} />;
}
