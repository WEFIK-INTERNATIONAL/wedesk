import { Suspense } from "react";
import { Queue } from "@/components/dashboard/queue";
import { listQueue } from "@/lib/jobs";
import { appUrl, requireShop } from "@/lib/session";
import { listServices } from "@/lib/shops";

export default async function QueuePage() {
  const { shop } = await requireShop();
  const [jobs, services, base] = await Promise.all([listQueue(shop.id), listServices(shop.id), appUrl()]);
  return (
    // The open job lives in the address, so Back closes it and a reload keeps it.
    <Suspense>
      <Queue first={jobs} hours={shop.hours} link={`${base}/s/${shop.slug}`} setup={{ prices: shop.rates.bw.single !== null, hours: shop.hours.length === 7, services: services.length > 0 }} />
    </Suspense>
  );
}
