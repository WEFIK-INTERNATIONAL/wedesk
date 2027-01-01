import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { ContactLink } from "@/components/contact-link";
import { Answer } from "@/components/help/answer";
import css from "@/components/help/help.module.css";
import { HelpSearch } from "@/components/help/search";
import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { Logo } from "@/components/logo";
import { CHAPTERS, type Chapter } from "@/lib/help";
import { BOARDS } from "@/lib/look";

export const metadata: Metadata = {
  title: "Help",
  description: "How to use every part of WeDesk, and what to do when something is wrong: jobs, printing, prices, files, messages and your login.",
};

/** Every chapter has a signboard colour of its own, like the shops. */
const board = (c: Chapter) => ({ "--board": BOARDS[c.board].bg, "--board-ink": BOARDS[c.board].ink }) as CSSProperties;
/** Whoever comes because something is wrong should not have to look for it. */
const WRONG_FIRST = [...CHAPTERS.slice(-1), ...CHAPTERS.slice(0, -1)];

export default function HelpPage() {
  return (
    <div>
      <div className="bg-yellow px-4 pt-4">
        <header className="mx-auto flex max-w-6xl items-center justify-between gap-2">
          <Link href="/" aria-label="WeDesk home" className="flex min-h-11 items-center">
            <Logo />
          </Link>
          <Link href="/dashboard" className="btn">
            <Icon name="list" />
            My jobs
          </Link>
        </header>
        <div className="mx-auto max-w-6xl pt-8 pb-3 sm:pt-12">
          <h1 className="wide text-[clamp(2.75rem,12vw,6rem)] leading-[0.95]">Help</h1>
          <p className="mt-4 max-w-2xl text-lg">How to use every part of WeDesk, and what to do when something is wrong.</p>
        </div>
      </div>
      <HelpSearch />

      <div className="px-4 py-6 lg:py-10">
        <div className="mx-auto max-w-6xl gap-10 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
          <nav aria-label="Chapters" className="lg:sticky lg:top-26 lg:self-start">
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-1">
              {WRONG_FIRST.map((c, i) => (
                <li key={c.id} className={i ? "" : "col-span-full lg:mb-2"}>
                  <a href={`#${c.id}`} style={board(c)} className={`flex h-full gap-2.5 rounded-md bg-(--board) p-3.5 leading-tight font-bold text-(--board-ink) transition-transform active:translate-y-px lg:min-h-12 lg:flex-row lg:items-center lg:justify-start lg:py-2 ${i ? "min-h-22 flex-col justify-between" : "min-h-14 items-center text-lg"}`}>
                    <Icon name={c.icon} className="size-6" />
                    {c.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <main className="mt-8 space-y-10 lg:mt-0">
            <ul aria-label="How to read this page" className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
              <li>
                <mark className={css.pen}>Yellow</mark> is what you tap
              </li>
              <li className="flex items-center gap-2">
                <span className={css.number}>1</span> is explained next to the picture
              </li>
              <li className="flex items-center gap-2">
                <span className="grid h-6 w-8 place-content-center rounded-sm bg-green-pale">
                  <Icon name="check" className="size-4" />
                </span>
                Good to know
              </li>
              <li className="flex items-center gap-2">
                <span className="grid h-6 w-8 place-content-center rounded-sm bg-pink-pale">
                  <Icon name="warn" className="size-4" />
                </span>
                Careful
              </li>
            </ul>

            {CHAPTERS.map((c) => (
              <section key={c.id} id={c.id} aria-labelledby={`${c.id}-title`} style={board(c)} className="slip overflow-hidden">
                <div className="flex items-start gap-4 bg-(--board) px-4 py-6 text-(--board-ink) sm:px-6 sm:py-8">
                  <Icon name={c.icon} className="size-9 sm:size-11" />
                  <div>
                    <h2 id={`${c.id}-title`} className="wide text-2xl">
                      {c.title}
                    </h2>
                    <p className="mt-1.5">{c.about}</p>
                  </div>
                </div>
                <div className={`bg-white ${css.answers}`}>
                  {c.groups.map((group) => (
                    <div key={group.name ?? c.id}>
                      {group.name && <h3 className="border-b border-line bg-counter px-4 pt-5 pb-3 text-lg sm:px-6">{group.name}</h3>}
                      {group.entries.map((entry) => (
                        <Answer key={entry.id} entry={entry} />
                      ))}
                    </div>
                  ))}
                </div>
              </section>
            ))}

            <section id="contact" className="rounded-[14px] bg-ink px-4 py-8 text-white sm:px-6">
              <h2 className="wide text-2xl">Not found here? Write to us</h2>
              <p className="mt-3 text-lg [&_.link]:text-yellow">
                <ContactLink />
              </p>
              <p className="mt-4 max-w-2xl">Tell us the link of your shop, what you tapped, and the exact words on the screen. A screenshot helps. Never send us your password or a customer&apos;s file.</p>
            </section>
          </main>
        </div>
      </div>

      <footer className="px-4 pb-10 text-center text-sm">
        <Link href="/privacy" className="inline-block px-3 py-2.5 underline-offset-4 hover:underline">
          Privacy
        </Link>
        <Link href="/terms" className="inline-block px-3 py-2.5 underline-offset-4 hover:underline">
          Terms
        </Link>
      </footer>
    </div>
  );
}
