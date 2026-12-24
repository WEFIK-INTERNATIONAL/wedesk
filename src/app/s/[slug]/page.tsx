import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { MyJobs } from "@/components/portal/my-jobs";
import { ServiceList } from "@/components/portal/service-list";
import type { Say } from "@/components/words";
import type { Shop } from "@/lib/db";
import { clock, istDate } from "@/lib/hours";
import type { Dict } from "@/lib/i18n";
import { formatMoney } from "@/lib/price";
import { listServices } from "@/lib/shops";
import { getShop, getWords, openText } from "./shop";

export default async function ShopPage({ params }: PageProps<"/s/[slug]">) {
  const { slug } = await params;
  const shop = await getShop(slug);
  const [{ say }, services] = await Promise.all([getWords(slug), listServices(shop.id, true)]);
  const open = openText(say, shop.hours);

  return (
    <>
      <header className="bg-(--board) px-4 pt-4 pb-8 text-(--board-ink)">
        <div className="mx-auto flex max-w-xl items-center gap-4">
          {shop.logoVersion !== null && (
            // eslint-disable-next-line @next/next/no-img-element -- already tiny, and served by our own route
            <img src={`/api/s/${slug}/logo?v=${shop.logoVersion}`} alt="" width={72} height={72} className="size-18 rounded-md bg-white object-contain p-1" />
          )}
          <div className="min-w-0">
            <h1 className="wide text-3xl text-balance [overflow-wrap:anywhere] max-[380px]:text-2xl">{shop.name}</h1>
            {shop.about && <p className="mt-2">{shop.about}</p>}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl space-y-10 px-4 pt-5">
        {(open || shop.address) && (
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft">
            {open && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <Icon name="clock" className="size-4" />
                {open}
              </span>
            )}
            {shop.address && (
              <span className="inline-flex items-start gap-1.5">
                <Icon name="pin" className="mt-0.5 size-4" />
                {shop.address}
              </span>
            )}
          </p>
        )}

        <MyJobs slug={slug} />

        {shop.paused ? (
          <section className="rounded-lg bg-pink-pale p-5">
            <h2 className="text-xl">{say("paused_title")}</h2>
            <p className="mt-1">{say("paused_text")}</p>
          </section>
        ) : (
          <SendSlip slug={slug} shop={shop} say={say} />
        )}

        <Link href={`/s/${slug}/track`} className="btn btn-line -mt-4 w-full">
          <Icon name="search" />
          {say("check_number")}
        </Link>

        {services.length > 0 && (
          <section aria-labelledby="services">
            <h2 id="services" className="mb-3 text-xl">
              {say("services")}
            </h2>
            <ServiceList slug={slug} services={services.map(({ id, name, category, govtFee, shopFee, feeFrom }) => ({ id, name, category, govtFee, shopFee, feeFrom }))} />
          </section>
        )}

        <FindUs shop={shop} say={say} />
        <Care shop={shop} say={say} />
      </main>
    </>
  );
}

/** The empty slip a customer is about to fill: what to press on the left, what they will get on the right. */
function SendSlip({ slug, shop, say }: { slug: string; shop: Shop; say: Say }) {
  const prices = [
    [say("bw"), shop.rates.bw.single],
    [say("color"), shop.colorOn ? shop.rates.color.single : null],
  ].filter((p): p is [string, number] => p[1] !== null);
  return (
    <section>
      <Link href={`/s/${slug}/print`} className="slip paper-yellow group block transition-transform active:translate-y-px">
        <span className="stub-top flex items-center justify-between gap-4 bg-(--paper) p-5 pb-6">
          <span>
            <span className="block text-2xl font-bold text-balance">{say("send_files")}</span>
            <span className="mt-2 block text-sm font-semibold">{say("send_files_hint")}</span>
          </span>
          <Icon name="next" className="size-9 transition-transform group-hover:translate-x-1" />
        </span>
        <span className="stub-bottom perforated-top flex items-center justify-between gap-4 bg-white px-5 py-4 text-sm font-semibold">
          {say("you_get")}
          <span className="flex gap-1" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="h-9 w-7 rounded-sm border-2 border-dashed border-edge" />
            ))}
          </span>
        </span>
      </Link>
      {prices.length > 0 && (
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 px-1 text-sm">
          {prices.map(([name, price]) => (
            <div key={name} className="flex gap-1.5">
              <dt className="text-soft">{name}</dt>
              <dd className="font-semibold">{say("per_page", { price: formatMoney(price) })}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function FindUs({ shop, say }: { shop: Shop; say: Say }) {
  const known = shop.hours.length === 7;
  if (!shop.address && !shop.phone && !shop.whatsapp && !shop.mapUrl && !known) return null;
  const today = (new Date(`${istDate()}T00:00:00Z`).getUTCDay() + 6) % 7;
  return (
    <section aria-labelledby="find-us">
      <h2 id="find-us" className="mb-3 text-xl">
        {say("find_us")}
      </h2>
      <div className="space-y-5 rounded-lg bg-white p-5">
        {shop.address && <p>{shop.address}</p>}
        {(shop.mapUrl || shop.phone || shop.whatsapp) && (
          <p className="flex flex-wrap gap-2">
            {shop.mapUrl && (
              <a href={shop.mapUrl} target="_blank" rel="noopener noreferrer" className="btn btn-line">
                <Icon name="pin" />
                {say("directions")}
              </a>
            )}
            {shop.phone && (
              <a href={`tel:${shop.phone}`} className="btn btn-line">
                <Icon name="phone" />
                {say("call")}
              </a>
            )}
            {shop.whatsapp && (
              <a href={`https://wa.me/${shop.whatsapp.slice(1)}`} target="_blank" rel="noopener noreferrer" className="btn btn-line">
                <Icon name="chat" />
                {say("whatsapp")}
              </a>
            )}
          </p>
        )}
        {known && (
          <div>
            <h3 className="text-sm font-semibold text-soft">{say("hours")}</h3>
            <dl className="mt-1 divide-y divide-line text-sm">
              {shop.hours.map((h, day) => (
                <div key={day} className={`flex justify-between gap-4 py-1.5 ${day === today ? "font-bold" : ""}`}>
                  <dt>{say(`day_${day}` as keyof Dict)}</dt>
                  <dd className="figures">{h ? `${clock(h.open)} – ${clock(h.close)}` : say("closed")}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </section>
  );
}

function Care({ shop, say }: { shop: Shop; say: Say }) {
  return (
    <section aria-labelledby="care" id="care-section">
      <h2 id="care" className="mb-3 text-xl">
        {say("care_title")}
      </h2>
      <ul className="space-y-2.5 text-sm">
        {[
          say("care_shop_only"),
          shop.keepDoneHours ? say("care_done", { hours: shop.keepDoneHours }) : say("care_done_now"),
          say("care_waiting", { hours: shop.keepWaitingHours }),
          say("care_yourself"),
          say("care_no_name"),
          say("care_details"),
        ].map((line) => (
          <li key={line} className="flex gap-2.5">
            <Icon name="check" className="mt-0.5 size-4 text-[#0b6b3a]" />
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}
