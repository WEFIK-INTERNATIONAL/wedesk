import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { PortalHeader } from "@/components/portal/header";
import { ServiceForm } from "@/components/portal/service-form";
import { formatMoney } from "@/lib/price";
import { getService } from "@/lib/shops";
import * as valid from "@/lib/validate";
import { getShop, getWords } from "../../shop";

async function load(params: PageProps<"/s/[slug]/services/[id]">["params"]) {
  const { slug, id } = await params;
  const shop = await getShop(slug);
  const service = valid.id.safeParse(id).success ? await getService(shop.id, id) : null;
  if (!service?.active) notFound();
  return { slug, shop, service };
}

export async function generateMetadata({ params }: PageProps<"/s/[slug]/services/[id]">): Promise<Metadata> {
  const { shop, service } = await load(params);
  return { title: { absolute: `${service.name}, ${shop.name}` }, description: service.about || undefined };
}

/** Only a government address may be called official, whatever link the shop pasted. */
const isGovernment = (host: string) => /(^|\.)(gov|nic)\.in$/.test(host);

export default async function ServicePage({ params }: PageProps<"/s/[slug]/services/[id]">) {
  const { slug, shop, service } = await load(params);
  const { say, locale } = await getWords(slug);
  const { govtFee, shopFee } = service;
  const host = service.officialUrl ? new URL(service.officialUrl).hostname.replace(/^www\./, "") : null;
  const updated = service.updatedAt.toLocaleDateString(`${locale}-IN-u-nu-latn`, { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });
  const from = (paise: number) => (service.feeFrom ? say("price_from", { price: formatMoney(paise) }) : formatMoney(paise));

  return (
    <>
      <PortalHeader slug={slug} name={shop.name} back={say("back")} title={service.name} />
      <main className="mx-auto w-full max-w-xl space-y-8 px-4 pt-6">
        {service.about && <p>{service.about}</p>}

        <Section title={say("charges")}>
          {govtFee === null && shopFee === null ? (
            <p className="font-semibold">{say("price_ask")}</p>
          ) : (
            <>
              <dl className="figures divide-y divide-line">
                {govtFee !== null && <Row name={say("govt_fee")}>{formatMoney(govtFee)}</Row>}
                {shopFee !== null && <Row name={say("shop_charge")}>{from(shopFee)}</Row>}
                {govtFee !== null && shopFee !== null && (
                  <Row name={say("total")} strong>
                    {from(govtFee + shopFee)}
                  </Row>
                )}
              </dl>
              {govtFee !== null && <p className="mt-3 text-sm text-soft">{say("fee_note")}</p>}
            </>
          )}
        </Section>

        {service.documents.length > 0 && (
          <Section title={say("bring")}>
            <ul className="space-y-1">
              {service.documents.map((d) => (
                <li key={d}>
                  {/* Ticking is only for the customer's own packing. Nothing is sent. */}
                  <label className="flex min-h-11 items-center gap-3 py-1 has-checked:text-soft">
                    <input type="checkbox" className="size-6 shrink-0 accent-ink" />
                    {d}
                  </label>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {service.duration && (
          <Section title={say("time_needed")}>
            <p>{service.duration}</p>
          </Section>
        )}

        {host && (
          <p>
            <a href={service.officialUrl} target="_blank" rel="noopener noreferrer" className="btn btn-line w-full">
              <Icon name="out" />
              <span className="min-w-0 truncate">
                {say(isGovernment(host) ? "official_site" : "more_info")}: {host}
              </span>
            </a>
          </p>
        )}

        {shop.paused ? (
          <p className="rounded-lg bg-pink-pale p-5 font-semibold">{say("error_paused")}</p>
        ) : (
          <ServiceForm slug={slug} serviceId={service.id} />
        )}
        <p className="text-center text-sm text-soft">{say("updated_on", { date: updated })}</p>
      </main>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg bg-white p-5">
      <h2 className="mb-2 text-lg">{title}</h2>
      {children}
    </section>
  );
}

function Row({ name, strong = false, children }: { name: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2.5 ${strong ? "text-lg font-bold" : ""}`}>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}
