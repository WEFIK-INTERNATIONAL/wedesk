import type { StaticImageData } from "next/image";
import { Fragment } from "react";
import Link from "@/components/link";
import { MEANING, type Entry, type Picture, type PictureName } from "@/lib/help";
import { en } from "@/lib/i18n/en";
import { PAPER, shopLabel } from "@/lib/status";
import accept from "./accept.webp";
import css from "./help.module.css";
import history from "./history.webp";
import job from "./job.webp";
import list from "./list.webp";
import page from "./page.webp";
import paper from "./paper.webp";
import printer from "./printer.webp";
import start from "./start.webp";

const PICTURES: Record<PictureName, StaticImageData> = { accept, history, job, list, page, paper, printer, start };

/** Turns [[Print]] into a word marked with a yellow pen, **Ready** into bold letters and [words](#paper) into a link. */
export function Marked({ text }: { text: string }) {
  const whole = text.replace(/(\d)-(\d)/g, "$1-\u2060$2"); // "1-3" stays on one line
  return whole.split(/(\[\[.+?\]\]|\*\*.+?\*\*|\[[^\][]+\]\([^)]+\))/).map((part, i) => {
    if (part.startsWith("[[")) return <mark key={i}>{part.slice(2, -2)}</mark>;
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    const [, words, to] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part) ?? [];
    if (!to) return part;
    const A = to.startsWith("#") ? "a" : Link;
    return (
      <A key={i} className="link" href={to}>
        {words}
      </A>
    );
  });
}

/** One question and everything about it. Closed until somebody wants it. The search reads data-words, see search.tsx. */
export function Answer({ entry: e }: { entry: Entry }) {
  return (
    <details id={e.id} data-words={e.words ?? ""}>
      <summary>{e.title}</summary>
      <div>
        {e.why && <h4>Why</h4>}
        {e.why && <p>{e.why}</p>}
        {e.text && (
          <p>
            <Marked text={e.text} />
          </p>
        )}
        {e.picture && <Screen picture={e.picture} />}
        {e.colours && <Colours />}
        {e.list && <List items={e.list} />}
        {e.why && e.steps && <h4>What to do</h4>}
        {e.steps && <Steps items={e.steps} />}
        {e.ways?.map((way) => (
          <Fragment key={way.name}>
            <h4>{way.name}</h4>
            <Steps items={way.steps} />
          </Fragment>
        ))}
        {e.rows && (
          <dl>
            {e.rows.map(([name, text]) => (
              <div key={name}>
                <dt>
                  <Marked text={name} />
                </dt>
                <dd>
                  <Marked text={text} />
                </dd>
              </div>
            ))}
          </dl>
        )}
        {e.tips?.map((text) => (
          <p key={text} className={css.tip}>
            <span className="sr-only">Good to know: </span>
            <Marked text={text} />
          </p>
        ))}
        {e.careful?.map((text) => (
          <p key={text} className={css.careful}>
            <span className="sr-only">Careful: </span>
            <Marked text={text} />
          </p>
        ))}
      </div>
    </details>
  );
}

// role="list": Safari no longer calls it a list once the numbers are our own.
export const Steps = ({ items, className }: { items: string[]; className?: string }) => (
  <ol role="list" className={className}>
    <Items items={items} />
  </ol>
);
const List = ({ items }: { items: string[] }) => (
  <ul role="list">
    <Items items={items} />
  </ul>
);
const Items = ({ items }: { items: string[] }) =>
  items.map((text) => (
    <li key={text}>
      <Marked text={text} />
    </li>
  ));

/** A real screen with numbers on it, and what they mean. */
function Screen({ picture: p }: { picture: Picture }) {
  const { src, width, height } = PICTURES[p.name];
  return (
    <figure className="grid items-start gap-6 sm:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
      {/* eslint-disable-next-line @next/next/no-img-element -- small already, and the image optimiser counts towards the free hosting plan */}
      <img src={src} width={width} height={height} alt={p.about} loading="lazy" className="mx-auto h-auto w-full max-w-72 rounded-lg shadow-[0_0_0_1.5px_var(--color-line),0_10px_30px_rgb(23_24_28/0.12)]" />
      <figcaption>
        <Steps items={p.marks} className={css.red} />
      </figcaption>
    </figure>
  );
}

/** The paper colours with both names of each state. Taken from where the screens take them, so they cannot differ. */
function Colours() {
  return (
    <div className="space-y-2.5">
      <p aria-hidden="true" className="flex text-sm text-soft">
        <span className="w-26 shrink-0 sm:w-36">You see</span>
        <span className="pl-4">The customer reads</span>
      </p>
      {(Object.keys(MEANING) as (keyof typeof MEANING)[]).map((status) => (
        <div key={status} className={`paper-${PAPER[status]} slip flex`}>
          <strong className="stub-left flex w-26 shrink-0 items-center justify-center bg-(--paper) px-2 text-center leading-tight sm:w-36 sm:text-lg">{shopLabel(status, "print")}</strong>
          <p className="stub-right min-w-0 flex-1 bg-white py-3 pr-3 pl-4">
            <strong className="block">“{status === "cancelled" || status === "expired" ? en[`status_${status}`] : en[`print_${status}`]}”</strong>
            <span className="block text-sm text-soft">
              <Marked text={MEANING[status]} />
            </span>
          </p>
        </div>
      ))}
    </div>
  );
}
