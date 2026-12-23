import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { appUrl, currentSession } from "@/lib/session";
import { RegisterForm } from "../account-forms";

export const metadata: Metadata = { title: "Open your shop" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  if (await currentSession()) redirect("/dashboard");
  const { shop } = await searchParams; // typed on the home page
  return <RegisterForm base={(await appUrl()).replace(/^https?:\/\//, "")} name={typeof shop === "string" ? shop.slice(0, 60) : ""} />;
}
