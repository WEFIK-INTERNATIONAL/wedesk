import { Marked, Steps } from "@/components/help/answer";
import css from "@/components/help/help.module.css";
import { Care } from "@/components/portal/care";
import { PortalHeader } from "@/components/portal/header";
import { statusText } from "@/components/portal/status-text";
import { customerGuide } from "@/lib/help-customer";
import { PAPER, type Status } from "@/lib/status";
import { getShop, getWords } from "../shop";

const STATES = ["received", "processing", "ready", "completed"] as const satisfies Status[];

/** Help for the customers of one shop, in their language and with the times this shop has chosen. */
export default async function CustomerHelpPage({ params }: PageProps<"/s/[slug]/help">) {
  const { slug } = await params;
  const [shop, { say, locale, dict }] = await Promise.all([getShop(slug), getWords(slug)]);
  return (
    <>
      <PortalHeader slug={slug} name={shop.name} back={say("back")} title={say("help")} />
      <main className="mx-auto w-full max-w-xl space-y-8 px-4 pt-5">
        <ol role="list" aria-label={say("your_number")} className="space-y-2">
          {STATES.map((status) => (
            <li key={status} className={`paper-${PAPER[status]} slip flex`}>
              <span aria-hidden="true" className="stub-left digits flex items-center bg-(--paper) px-4 py-3.5 text-xl">
                4821
              </span>
              <span className="stub-right flex flex-1 items-center bg-white px-4 font-semibold">{statusText(say, "print", status)}</span>
            </li>
          ))}
        </ol>

        <div className={`overflow-hidden rounded-lg bg-white ${css.answers}`}>
          {customerGuide(locale, dict).map(({ id, title, text, steps }, i) => (
            <details key={id} id={id} open={i === 0}>
              <summary>{title}</summary>
              <div>
                {text && (
                  <p>
                    <Marked text={text} />
                  </p>
                )}
                {steps && <Steps items={steps} />}
              </div>
            </details>
          ))}
        </div>

        <Care shop={shop} say={say} />
      </main>
    </>
  );
}
