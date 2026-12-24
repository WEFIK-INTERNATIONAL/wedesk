import type { Metadata } from "next";
import localFont from "next/font/local";
import { PosterSheet } from "@/components/poster-sheet";
import { appUrl, requireShop } from "@/lib/session";
import { PosterBar } from "./poster-bar";

export const metadata: Metadata = { title: "Poster", robots: { index: false } };

// Only here, where the shop's computer loads them once and paper shows the difference.
const hindi = localFont({ src: "../../fonts/anek-devanagari-700.woff2", variable: "--font-hindi", weight: "700", preload: false });
const bengali = localFont({ src: "../../fonts/anek-bangla-700.woff2", variable: "--font-bengali", weight: "700", preload: false });

export default async function PosterPage({ searchParams }: PageProps<"/poster">) {
  const { shop } = await requireShop();
  const size = (await searchParams).size === "a5" ? "a5" : "a4";
  const mm = size === "a4" ? "1mm" : "0.7071mm";
  return (
    <main className={`${hindi.variable} ${bengali.variable} min-h-dvh py-6 print:p-0`}>
      {/* Real millimetres on paper. On a small screen the same poster, just as wide as fits. */}
      <style>{`:root{--mm:min(${mm},calc((100vw - 2rem)/210))}@page{size:${size.toUpperCase()} portrait;margin:0}@media print{:root{--mm:${mm}}html{background:#fff!important}}`}</style>
      <PosterBar size={size} />
      <PosterSheet
        name={shop.name}
        board={shop.board}
        link={`${await appUrl()}/s/${shop.slug}`}
        language={shop.language}
        logo={shop.logoVersion === null ? null : `/api/s/${shop.slug}/logo?v=${shop.logoVersion}`}
        unit="var(--mm)"
        className="mx-auto shadow-[0_10px_40px_rgb(23_24_28/0.18)] [font-family:var(--font-anek),var(--font-hindi),var(--font-bengali),sans-serif] print:shadow-none"
      />
    </main>
  );
}
