import type { Metadata } from "next";
import localFont from "next/font/local";
import type { CSSProperties, ReactNode } from "react";
import { Mark } from "@/components/logo";
import { Qr } from "@/components/qr";
import type { Locale } from "@/lib/i18n";
import { boardOf } from "@/lib/look";
import { appUrl, requireShop } from "@/lib/session";
import { PosterBar } from "./poster-bar";

export const metadata: Metadata = { title: "Poster", robots: { index: false } };

// Only here, where the shop's computer loads them once and paper shows the difference.
const hindi = localFont({ src: "../../fonts/anek-devanagari-700.woff2", variable: "--font-hindi", weight: "700", preload: false });
const bengali = localFont({ src: "../../fonts/anek-bangla-700.woff2", variable: "--font-bengali", weight: "700", preload: false });

const WORDS: Record<Locale, { title: string; steps: [string, string, string]; promise: string; check: string }> = {
  en: {
    title: "Send files from your phone",
    steps: ["Scan this code", "Send your file", "Show your number"],
    promise: "No app. No WhatsApp number.",
    check: "Your phone must show this shop's name.",
  },
  hi: {
    title: "फ़ोन से फ़ाइल भेजें",
    steps: ["कोड स्कैन करें", "फ़ाइल भेजें", "अपना नंबर दिखाएँ"],
    promise: "न ऐप चाहिए, न WhatsApp नंबर।",
    check: "फ़ोन पर इसी दुकान का नाम दिखना चाहिए।",
  },
  bn: {
    title: "ফোন থেকে ফাইল পাঠান",
    steps: ["কোড স্ক্যান করুন", "ফাইল পাঠান", "আপনার নম্বর দেখান"],
    promise: "অ্যাপ লাগবে না, WhatsApp নম্বরও না।",
    check: "ফোনে এই দোকানের নামই দেখাতে হবে।",
  },
};

/** Every measure is a multiple of --u: 1 mm on A4, and less on A5 so the same poster fits. */
const u = (...n: number[]) => n.map((x) => `calc(var(--u)*${x})`).join(" ");

export default async function PosterPage({ searchParams }: PageProps<"/poster">) {
  const { shop } = await requireShop();
  const size = (await searchParams).size === "a5" ? "a5" : "a4";
  const link = `${await appUrl()}/s/${shop.slug}`;
  const board = boardOf(shop.board);
  const main = (shop.language in WORDS ? shop.language : "en") as Locale;
  const others = (Object.keys(WORDS) as Locale[]).filter((l) => l !== main);

  // The name fills the board on one, two or three lines, however long it is.
  const length = [...shop.name].length;
  const lines = length <= 14 ? 1 : length <= 34 ? 2 : 3;
  const nameSize = Math.min(24, (shop.logoVersion === null ? 186 : 150) / ((length / lines) * 0.7));

  return (
    <main className={`${hindi.variable} ${bengali.variable} min-h-dvh py-6 print:p-0`}>
      <style>{`@page{size:${size.toUpperCase()} portrait;margin:0}@media print{html{background:#fff!important}}`}</style>
      <PosterBar size={size} />
      <article
        className="mx-auto flex flex-col overflow-hidden bg-white shadow-[0_10px_40px_rgb(23_24_28/0.18)] [font-family:var(--font-anek),var(--font-hindi),var(--font-bengali),sans-serif] [print-color-adjust:exact] print:shadow-none"
        style={{ "--u": size === "a4" ? "1mm" : "0.7071mm", width: u(210), height: u(296.5) } as CSSProperties}
      >
        <header className="flex items-center" style={{ background: board.bg, color: board.ink, padding: u(13, 12, 11), gap: u(7) }}>
          {shop.logoVersion !== null && (
            // eslint-disable-next-line @next/next/no-img-element -- our own small image
            <img src={`/api/s/${shop.slug}/logo?v=${shop.logoVersion}`} alt="" className="bg-white object-contain" style={{ width: u(32), height: u(32), padding: u(2), borderRadius: u(3) }} />
          )}
          <h1 className="wide leading-[1.02]" style={{ fontSize: u(nameSize) }}>
            {shop.name}
          </h1>
        </header>

        <div className="flex min-h-0 flex-1 flex-col items-center text-center" style={{ padding: u(8, 12, 9), gap: u(5) }}>
          <div>
            <p lang={main} className="font-bold" style={{ fontSize: u(14.5), lineHeight: 1.2 }}>
              {WORDS[main].title}
            </p>
            <p className="flex justify-center font-bold" style={{ fontSize: u(7.6), gap: u(9), marginTop: u(1) }}>
              {others.map((l) => (
                <span key={l} lang={l} className="leading-[1.4]">
                  {WORDS[l].title}
                </span>
              ))}
            </p>
          </div>

          {/* Takes whatever height is left, so a long shop name never pushes the poster over the edge. */}
          <div className="flex min-h-0 w-full flex-1 justify-center">
            <Qr value={link} label={`QR code for ${link}`} style={{ height: "100%", maxHeight: u(118) }} />
          </div>

          <ol className="grid w-full grid-cols-3" style={{ gap: u(5) }}>
            {[<ScanArt key="scan" />, <SendArt key="send" />, <NumberArt key="number" />].map((art, i) => (
              <Step key={i} art={art} number={i + 1}>
                {[main, ...others].map((l, k) => (
                  <span key={l} lang={l} className="block font-bold" style={{ fontSize: u(k === 0 ? 6 : 4.6), lineHeight: 1.35 }}>
                    {WORDS[l].steps[i]}
                  </span>
                ))}
              </Step>
            ))}
          </ol>

          <footer className="w-full" style={{ borderTop: `${u(0.5)} solid #17181c`, paddingTop: u(4) }}>
            <p lang={main} className="font-bold" style={{ fontSize: u(7), lineHeight: 1.3 }}>
              {WORDS[main].promise}
            </p>
            <div className="flex items-end justify-between text-left font-semibold" style={{ fontSize: u(4), marginTop: u(3), gap: u(6) }}>
              <p>
                <span lang={main} className="block">
                  {WORDS[main].check}
                </span>
                {link.replace(/^https?:\/\//, "")}
              </p>
              <p className="flex shrink-0 items-center" style={{ gap: u(1.5) }}>
                <Mark className="size-[1.7em]" />
                WeDesk
              </p>
            </div>
          </footer>
        </div>
      </article>
    </main>
  );
}

function Step({ art, number, children }: { art: ReactNode; number: number; children: ReactNode }) {
  return (
    <li className="flex flex-col items-center" style={{ gap: u(2.5) }}>
      <span className="relative">
        {art}
        <span
          className="digits absolute grid place-content-center rounded-full bg-ink text-white"
          style={{ fontSize: u(5), width: u(9), height: u(9), left: u(-7), top: u(-2) }}
        >
          {number}
        </span>
      </span>
      <span>{children}</span>
    </li>
  );
}

function Art({ box = "0 0 60 60", children }: { box?: string; children: ReactNode }) {
  return (
    <svg viewBox={box} fill="none" stroke="#17181c" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ height: u(24) }}>
      {children}
    </svg>
  );
}

const ScanArt = () => (
  <Art>
    <rect x="17" y="4" width="26" height="52" rx="5" fill="#fff" />
    <path d="M26 9h8M22 24v-5h5M38 24v-5h-5M22 35v5h5M38 35v5h-5" />
    <path d="M27 25h6v9h-6z" fill="#17181c" stroke="none" />
  </Art>
);

const SendArt = () => (
  <Art>
    <path d="M16 5h20l10 10v40H16z" fill="#fff" />
    <path d="M36 5v10h10" />
    <path d="M31 46V26m-8 8 8-8 8 8" strokeWidth="3.4" />
  </Art>
);

const NumberArt = () => (
  <Art box="0 0 74 60">
    <path d="M6 12h62v13a5 5 0 0 0 0 10v13H6V35a5 5 0 0 0 0-10z" fill="#ffd42a" />
    <text x="37" y="36.2" textAnchor="middle" fill="#17181c" stroke="none" fontSize="17" fontWeight="800" style={{ fontStretch: "125%" }}>
      4821
    </text>
  </Art>
);
