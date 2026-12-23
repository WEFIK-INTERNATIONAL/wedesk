import type { Metadata } from "next";
import { QrTools } from "@/components/dashboard/qr-tools";
import { appUrl, requireShop } from "@/lib/session";

export const metadata: Metadata = { title: "QR code" };

export default async function QrPage() {
  const { shop } = await requireShop();
  return <QrTools link={`${await appUrl()}/s/${shop.slug}`} slug={shop.slug} />;
}
