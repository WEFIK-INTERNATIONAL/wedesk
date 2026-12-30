import type { Metadata } from "next";
import { PrinterPage } from "@/components/dashboard/printer-page";
import { findRequest, getComputer, printerView } from "@/lib/computers";
import { appUrl, requireShop } from "@/lib/session";
import { computerCode } from "@/lib/validate";

export const metadata: Metadata = { title: "Printer" };

/** ?code= is the request of a computer or phone that wants to print for this shop. */
export default async function PrinterRoute({ searchParams }: PageProps<"/dashboard/printer">) {
  const [{ shop }, given, base] = await Promise.all([requireShop(), searchParams, appUrl()]);
  const code = computerCode.safeParse(given.code).data;
  const [computer, request] = await Promise.all([getComputer(shop.id), code ? findRequest(code) : null]);
  return (
    <PrinterPage
      shop={shop.name}
      address={`${base}/dashboard/printer`}
      request={"code" in given ? (request ?? "gone") : null}
      // Field by field: the hash of its key stays on the server.
      device={
        computer && {
          ...printerView(computer, shop.hours),
          seenAt: computer.seenAt.toISOString(),
          printers: computer.printers,
          chosen: { bw: computer.bw, color: computer.color, auto: computer.auto, slip: computer.slip },
          test: computer.test,
        }
      }
    />
  );
}
