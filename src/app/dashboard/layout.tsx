import type { Metadata } from "next";
import { Shell } from "@/components/dashboard/shell";
import { boardOf } from "@/lib/look";
import { requireShop } from "@/lib/session";

export const metadata: Metadata = { title: { default: "Jobs", template: "%s | WeDesk" }, robots: { index: false } };

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const { shop } = await requireShop();
  const board = boardOf(shop.board);
  return (
    <div style={{ "--board": board.bg, "--board-ink": board.ink } as React.CSSProperties}>
      <Shell shop={{ name: shop.name, slug: shop.slug, paused: shop.paused, colorOn: shop.colorOn, hasColor: shop.rates.color.single !== null }}>{children}</Shell>
    </div>
  );
}
