import { redirect } from "next/navigation";
import { PortalHeader } from "@/components/portal/header";
import { PrintForm } from "@/components/portal/print-form";
import { getShop, getWords } from "../shop";

export default async function PrintPage({ params }: PageProps<"/s/[slug]/print">) {
  const { slug } = await params;
  const [shop, { say }] = await Promise.all([getShop(slug), getWords(slug)]);
  if (shop.paused) redirect(`/s/${slug}`); // the shop page explains
  return (
    <>
      <PortalHeader slug={slug} name={shop.name} back={say("back")} title={say("send_files")} />
      <PrintForm shop={{ slug, name: shop.name, rates: shop.rates, colorOn: shop.colorOn, duplexOn: shop.duplexOn }} />
    </>
  );
}
