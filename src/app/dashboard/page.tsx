import { Suspense } from "react";
import { Queue } from "@/components/dashboard/queue";
import { getComputer, printerView } from "@/lib/computers";
import { listQueue } from "@/lib/jobs";
import { pushAddress, pushKey } from "@/lib/push";
import { appUrl, requireShop } from "@/lib/session";
import { listServices } from "@/lib/shops";

export default async function QueuePage() {
  const { id, shop } = await requireShop();
  const [jobs, services, base, address, computer] = await Promise.all([listQueue(shop.id), listServices(shop.id), appUrl(), pushAddress(id), getComputer(shop.id)]);
  const printer = computer ? printerView(computer, shop.hours) : null;
  return (
    // The open job lives in the address, so Back closes it and a reload keeps it.
    <Suspense>
      <Queue
        first={jobs}
        hours={shop.hours}
        link={`${base}/s/${shop.slug}`}
        setup={{ prices: shop.rates.bw.single !== null, hours: shop.hours.length === 7, services: services.length > 0 }}
        push={{ key: pushKey(), address }}
        printer={printer}
      />
    </Suspense>
  );
}
