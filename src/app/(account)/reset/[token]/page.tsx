import type { Metadata } from "next";
import { ResetForm } from "../../account-forms";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default async function ResetPage({ params }: PageProps<"/reset/[token]">) {
  return <ResetForm token={(await params).token} />;
}
