import type { Metadata } from "next";
import { Services } from "@/components/dashboard/services";
import { requireShop } from "@/lib/session";
import { listServices } from "@/lib/shops";

export const metadata: Metadata = { title: "Services" };

export default async function ServicesPage() {
  const { shop } = await requireShop();
  return <Services slug={shop.slug} services={await listServices(shop.id)} />;
}
