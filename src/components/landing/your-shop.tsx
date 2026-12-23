"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { PosterSheet } from "@/components/poster-sheet";
import { BOARDS, boardOf, type Board } from "@/lib/look";
import { slugify } from "@/lib/slug";

const EXAMPLE = "Sharma Xerox";
type YourShop = { typed: string; setTyped: (name: string) => void; name: string; board: Board; setBoard: (b: Board) => void };
const Context = createContext<YourShop | null>(null);

/** Type a name once and every picture on the page becomes that shop. */
export function YourShopProvider({ children }: { children: ReactNode }) {
  const [typed, setTyped] = useState("");
  const [board, setBoard] = useState<Board>("blue");
  return <Context value={{ typed, setTyped, name: typed.trim() || EXAMPLE, board, setBoard }}>{children}</Context>;
}

export function useYourShop(): YourShop {
  const shop = useContext(Context);
  if (!shop) throw new Error("useYourShop needs <YourShopProvider> above it");
  return shop;
}

/** Carries the typed name straight into the sign-up form. */
export function NameForm({ id, dark = false }: { id: string; dark?: boolean }) {
  const { typed, setTyped } = useYourShop();
  return (
    <form action="/register" className="flex max-w-xl flex-col gap-2 sm:flex-row sm:items-end">
      <label htmlFor={id} className="flex-1 text-left">
        <span className="block text-sm font-semibold">Type your shop&apos;s name</span>
        <input id={id} name="shop" className="field mt-1.5 h-15 text-lg text-ink" maxLength={60} autoComplete="organization" placeholder={EXAMPLE} value={typed} onChange={(e) => setTyped(e.target.value)} />
      </label>
      <button className={`btn btn-big ${dark ? "bg-white text-ink hover:bg-counter" : ""}`}>Open my shop</button>
    </form>
  );
}

export function PosterPreview() {
  const { name, board, setBoard } = useYourShop();
  return (
    <div className="flex flex-col items-center gap-6">
      <div role="img" aria-label={`Poster for ${name} with a QR code and three steps: scan, send your file, show your number`}>
        <PosterSheet name={name} board={board} language="en" link={`https://wedesk.wefik.in/s/${slugify(name) || "your-shop"}`} unit="1.62px" className="rotate-[-1.2deg] shadow-[0_18px_50px_rgb(23_24_28/0.25)]" />
      </div>
      <div role="group" aria-label="Colour of your board" className="grid grid-cols-4 gap-2.5 sm:grid-cols-8">
        {(Object.keys(BOARDS) as Board[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-label={BOARDS[key].label}
            aria-pressed={board === key}
            onClick={() => setBoard(key)}
            className="grid size-11 place-content-center rounded-full aria-pressed:outline-3 aria-pressed:outline-offset-2 aria-pressed:outline-ink"
            style={{ background: BOARDS[key].bg, color: BOARDS[key].ink }}
          >
            {board === key && <Icon name="check" />}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The last thing on the page is their own signboard, with the button under it. */
export function FinalBoard() {
  const { name, board } = useYourShop();
  const colours = boardOf(board);
  return (
    <section className="px-4 py-20 transition-colors duration-300 sm:py-28" style={{ background: colours.bg, color: colours.ink }}>
      <div className="mx-auto max-w-6xl">
        <p className="wide text-[clamp(2.75rem,9vw,7.5rem)] leading-[0.98] text-balance [overflow-wrap:anywhere]">{name}</p>
        <p className="mt-6 mb-8 max-w-xl text-lg">Your page, your QR code and your job list are ready as soon as you sign up.</p>
        <NameForm id="shop-end" dark={colours.ink === "#ffffff"} />
      </div>
    </section>
  );
}
