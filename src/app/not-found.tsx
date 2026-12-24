import Link from "@/components/link";
import { Logo } from "@/components/logo";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6">
      <Logo />
      <h1 className="mt-6 text-2xl">This page is not here</h1>
      <p>If you scanned a shop&apos;s QR code, scan it again. If you had a job number, it may be older than 30 days.</p>
      <p>
        <Link href="/" className="btn">
          Go to WeDesk
        </Link>
      </p>
    </main>
  );
}
