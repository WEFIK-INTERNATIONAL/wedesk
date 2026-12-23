import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Slip } from "@/components/portal/slip";
import { customerJob } from "@/lib/jobs";
import * as valid from "@/lib/validate";
import { getShop } from "../../shop";

// The address is the key to this job, so it must not be indexed.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function JobPage({ params, searchParams }: PageProps<"/s/[slug]/job/[token]">) {
  const { slug, token } = await params;
  const shop = await getShop(slug);
  if (!valid.token.safeParse(token).success) notFound();
  const job = await customerJob(shop.id, token);
  if (!job) notFound();
  return <Slip slug={slug} shop={shop.name} token={token} first={job} fresh={"new" in (await searchParams)} />;
}
