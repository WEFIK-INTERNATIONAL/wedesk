import { Icon } from "@/components/icon";
import type { Say } from "@/components/words";
import type { Shop } from "@/lib/db";

/** What happens to a customer's files, with the times this shop has chosen. */
export function Care({ shop, say }: { shop: Shop; say: Say }) {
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
