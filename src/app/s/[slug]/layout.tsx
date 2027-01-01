import type { Metadata } from "next";
import Link from "@/components/link";
import { InAppNotice } from "@/components/portal/in-app-notice";
import { LanguageSwitch } from "@/components/portal/language-switch";
import { Words } from "@/components/words";
import { boardOf } from "@/lib/look";
import { getShop, getWords } from "./shop";

export async function generateMetadata({ params }: LayoutProps<"/s/[slug]">): Promise<Metadata> {
  const shop = await getShop((await params).slug);
  return {
    title: { absolute: shop.name },
    description: [shop.about, shop.address].filter(Boolean).join(" ") || `Send files to ${shop.name} and get a number.`,
  };
}

export default async function ShopLayout({ children, params }: LayoutProps<"/s/[slug]">) {
  const { slug } = await params;
  const [shop, { locale, dict, say }] = await Promise.all([getShop(slug), getWords(slug)]);
  const board = boardOf(shop.board);
  return (
    <Words dict={dict} locale={locale}>
      <div lang={locale} className="flex min-h-dvh flex-col" style={{ "--board": board.bg, "--board-ink": board.ink } as React.CSSProperties}>
        <InAppNotice />
        <LanguageSwitch />
        {children}
        <footer className="mx-auto mt-auto flex w-full max-w-xl flex-wrap justify-center px-4 pt-12 pb-8 text-xs">
          <Link href={`/s/${slug}/help`} className="link p-2.5">
            {say("help")}
          </Link>
          <Link href="/" className="p-2.5 underline-offset-2 hover:underline">
            {say("made_with")}
          </Link>
        </footer>
      </div>
    </Words>
  );
}
