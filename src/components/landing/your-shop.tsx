"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { PosterSheet } from "@/components/poster-sheet";
import { BOARDS, boardOf, type Board } from "@/lib/look";
import { slugify } from "@/lib/slug";
import css from "./landing.module.css";
import { Seen } from "./motion";

/** Stands wherever the visitor's own shop will be, until they type its name. */
const BLANK = "Your Shop Name";
type YourShop = { typed: string; setTyped: (name: string) => void; name: string; link: string; board: Board; setBoard: (b: Board) => void };
const Context = createContext<YourShop | null>(null);

/** Type a name once and every picture on the page becomes that shop. */
export function YourShopProvider({ children }: { children: ReactNode }) {
  const [typed, setTyped] = useState("");
  const [board, setBoard] = useState<Board>("blue");
  const link = `https://wedesk.wefik.in/s/${slugify(typed) || "your-shop"}`;
  return <Context value={{ typed, setTyped, name: typed.trim() || BLANK, link, board, setBoard }}>{children}</Context>;
}

export function useYourShop(): YourShop {
  const shop = useContext(Context);
  if (!shop) throw new Error("useYourShop needs <YourShopProvider> above it");
  return shop;
}

/** Carries the typed name straight into the sign-up form. */
export function NameForm({ id, label = "Type your shop's name", dark = false }: { id: string; label?: string; dark?: boolean }) {
  const { typed, setTyped } = useYourShop();
  return (
    <form action="/register" className="flex max-w-xl flex-col gap-2 sm:flex-row sm:items-end">
      <label htmlFor={id} className="flex-1 text-left">
        <span className="block text-sm font-semibold">{label}</span>
        <input id={id} name="shop" className="field mt-1.5 h-15 text-lg text-ink" maxLength={60} autoComplete="organization" placeholder={BLANK} value={typed} onChange={(e) => setTyped(e.target.value)} />
      </label>
      <button className={`btn btn-big ${dark ? "bg-white text-ink hover:bg-counter" : ""}`}>Open my shop</button>
    </form>
  );
}

export function PosterPreview() {
  const { name, link, board, setBoard } = useYourShop();
  return (
    <div className="flex flex-col items-center gap-8">
      <Seen role="img" aria-label={`A printer with the poster for ${name}: a QR code and three steps, scan, send your file, show your number`} className="flex flex-col items-center">
        <span className="relative z-10 h-5 w-[calc(100%+2rem)] rounded-md bg-ink" />
        <div className={css.slot}>
          <PosterSheet name={name} board={board} language="en" link={link} unit="min(1.62px, 0.4vw)" className={`${css.paper} shadow-[0_18px_50px_rgb(23_24_28/0.25)]`} />
        </div>
      </Seen>
      <div role="group" aria-labelledby="pick-colour" className="grid grid-cols-4 gap-2.5 sm:grid-cols-8">
        <p id="pick-colour" className="col-span-full text-center text-sm font-semibold">
          Pick your colour
        </p>
        {(Object.keys(BOARDS) as Board[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-label={BOARDS[key].label}
            aria-pressed={board === key}
            onClick={() => setBoard(key)}
            className="grid size-11 place-content-center rounded-full transition-transform duration-150 hover:scale-110 active:scale-95 aria-pressed:outline-3 aria-pressed:outline-offset-2 aria-pressed:outline-ink"
            style={{ background: BOARDS[key].bg, color: BOARDS[key].ink }}
          >
            {board === key && <Icon name="check" />}
          </button>
        ))}
      </div>
    </div>
  );
}

/** On a phone the first form is soon far away. The button comes back after the demo, and goes when the last form is in sight. */
export function StartBar() {
  const { typed } = useYourShop();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const demo = document.getElementById("demo")!;
    const end = document.getElementById("shop-end")!;
    const watch = new IntersectionObserver(() => setShown(demo.getBoundingClientRect().bottom < 0 && end.getBoundingClientRect().top > innerHeight));
    watch.observe(demo);
    watch.observe(end);
    return () => watch.disconnect();
  }, []);
  return (
    <form action="/register" inert={!shown} className={`dock z-20 transition-transform duration-300 sm:hidden ${shown ? "" : "translate-y-full"}`}>
      <input type="hidden" name="shop" value={typed} />
      <p className="p-3">
        <button className="btn min-h-13 w-full text-lg">Open my shop</button>
      </p>
    </form>
  );
}

/** The last thing on the page is their own signboard. The shutter in front of it goes up. */
export function FinalBoard() {
  const { typed, board } = useYourShop();
  const colours = boardOf(board);
  return (
    <section>
      <Seen className="relative overflow-hidden px-4 py-20 transition-colors duration-300 sm:py-28" style={{ background: colours.bg, color: colours.ink }}>
        <div className={css.shutter} aria-hidden="true" />
        <div className="mx-auto max-w-6xl">
          <h2 className="wide text-[clamp(2.75rem,9vw,7.5rem)] leading-[0.98] [overflow-wrap:anywhere]">{typed.trim() || "Open your shop"}</h2>
          <p className="mt-6 mb-8 max-w-2xl text-lg">Your page, your QR code and your job list are ready as soon as you sign up.</p>
          <NameForm id="shop-end" dark={colours.ink === "#ffffff"} />
        </div>
      </Seen>
    </section>
  );
}
