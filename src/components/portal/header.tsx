import { Icon } from "@/components/icon";
import Link from "@/components/link";

/** The narrow signboard on every page after the first. */
export function PortalHeader({ slug, name, back, title }: { slug: string; name: string; back: string; title: string }) {
  return (
    <header className="bg-(--board) px-4 pb-5 text-(--board-ink)">
      <div className="mx-auto max-w-xl">
        <Link href={`/s/${slug}`} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 pr-3 text-sm font-semibold">
          <Icon name="back" />
          <span className="sr-only">{back}: </span>
          {name}
        </Link>
        <h1 className="mt-1 text-2xl">{title}</h1>
      </div>
    </header>
  );
}
