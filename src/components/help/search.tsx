"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";

type Hit = { id: string; title: string; score: number; colour: string };

/** "Wi-Fi" and "wifi" are the same word here. */
const plain = (text: string) => text.toLowerCase().replace(/[-\u2060’']/g, "");

/** Reads the answers that are on the page already. Words in the title count most, then the extra words of an answer. */
function search(text: string): Hit[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  const hits: Hit[] = [];
  for (const answer of document.querySelectorAll<HTMLDetailsElement>("details[data-words]")) {
    const title = answer.querySelector("summary")!.textContent;
    const [first, second, rest] = [title, answer.dataset.words!, answer.textContent].map(plain);
    const scores = words.map((w) => (first!.includes(w) ? 9 : second!.includes(w) ? 4 : rest!.includes(w) ? 1 : 0));
    if (scores.includes(0)) continue;
    hits.push({ id: answer.id, title, score: scores.reduce<number>((a, b) => a + b, 0), colour: getComputedStyle(answer).getPropertyValue("--board") });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 10);
}

/** An address such as /help#paper names an answer, which then has to open. */
function show(id: string) {
  const answer = document.getElementById(decodeURIComponent(id));
  if (!(answer instanceof HTMLDetailsElement)) return;
  answer.open = true;
  answer.scrollIntoView();
  answer.querySelector("summary")!.focus({ preventScroll: true });
}

export function HelpSearch() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);

  useEffect(() => {
    const named = () => show(location.hash.slice(1));
    /** Whoever opens an answer finds its address in the browser, to send it to somebody. */
    const opened = (e: Event) => {
      const answer = e.target as HTMLDetailsElement;
      if (answer.open && answer.id) history.replaceState(history.state, "", `#${answer.id}`);
    };
    named();
    addEventListener("hashchange", named);
    document.addEventListener("toggle", opened, true);
    return () => {
      removeEventListener("hashchange", named);
      document.removeEventListener("toggle", opened, true);
    };
  }, []);

  function look(text: string) {
    setQ(text);
    setHits(text.trim().length > 1 ? search(text) : null);
  }

  return (
    <div role="search" className="sticky top-0 z-20 bg-yellow px-4 py-3" onKeyDown={(e) => e.key === "Escape" && look("")}>
      <div className="relative mx-auto max-w-6xl">
        <label className="relative block max-w-2xl">
          <span className="sr-only">Search the help</span>
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-6 -translate-y-1/2" />
          <input type="search" className="field h-13 pl-12 text-lg" placeholder="Search: paper, price…" autoComplete="off" enterKeyHint="search" value={q} onChange={(e) => look(e.target.value)} />
        </label>
        <div role="status" className="sr-only">
          {hits && (hits.length ? `${hits.length} answers` : "Nothing found")}
        </div>
        {hits && (
          <div className="absolute inset-x-0 top-full mt-2 max-h-[min(70dvh,34rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-lg bg-white shadow-[0_12px_50px_rgb(23_24_28/0.35)]">
            {hits.length ? (
              <ul className="divide-y divide-line">
                {hits.map((hit) => (
                  <li key={hit.id}>
                    <a
                      href={`#${hit.id}`}
                      className="flex min-h-13 items-center gap-3 px-4 py-3 font-semibold hover:bg-counter"
                      onClick={(e) => {
                        e.preventDefault();
                        look("");
                        show(hit.id);
                      }}
                    >
                      <span aria-hidden="true" className="size-4 shrink-0 rounded-sm shadow-[0_0_0_1px_rgb(23_24_28/0.25)]" style={{ background: hit.colour }} />
                      {hit.title}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="p-4">
                Nothing found for “{q.trim()}”. Try one word, such as paper, password or price.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
