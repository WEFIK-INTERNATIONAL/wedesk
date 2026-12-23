import { PortalHeader } from "@/components/portal/header";
import { TrackForm } from "@/components/portal/track-form";
import { getShop, getWords } from "../shop";

export default async function TrackPage({ params }: PageProps<"/s/[slug]/track">) {
  const { slug } = await params;
  const [shop, { say }] = await Promise.all([getShop(slug), getWords(slug)]);
  return (
    <>
      <PortalHeader slug={slug} name={shop.name} back={say("back")} title={say("check_number")} />
      <TrackForm slug={slug} />
    </>
  );
}
