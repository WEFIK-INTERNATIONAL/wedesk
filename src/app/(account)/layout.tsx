import Link from "@/components/link";
import { Logo } from "@/components/logo";

export default function AccountLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-dvh flex-col items-center px-4 py-8 sm:justify-center">
      <Link href="/" aria-label="WeDesk home">
        <Logo />
      </Link>
      <div className="mt-8 w-full max-w-md rounded-lg bg-white p-6 sm:p-8">{children}</div>
      <Link href="/help" className="link mt-3 p-2.5 text-sm">
        Help
      </Link>
    </main>
  );
}
