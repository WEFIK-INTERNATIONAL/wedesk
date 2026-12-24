import type { Metadata } from "next";
import { ContactLink } from "@/components/contact-link";
import Link from "@/components/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Terms", description: "The rules for using WeDesk, for customers who send files and for shops that receive them." };

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <header>
        <Link href="/" aria-label="WeDesk home">
          <Logo />
        </Link>
      </header>
      <main className="mt-12 space-y-10 pb-16 [&_h2]:text-xl [&_li]:mt-2 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        <div>
          <h1 className="text-3xl">The rules for using WeDesk</h1>
          <p className="mt-4 text-lg">WeDesk is run by Wefik in Kolkata. By sending something to a shop, or by opening a shop, you agree to what is on this page.</p>
        </div>

        <section>
          <h2>What WeDesk does, and what it does not</h2>
          <ul>
            <li>WeDesk carries a file or a request to one shop and shows how far it has got. The shop does the work, sets its own prices and takes the payment. If something is wrong with the work, talk to the shop.</li>
            <li>WeDesk is not a government service and is not connected to one. The shop types in the government fees on its page, so check them on the official website.</li>
            <li>
              Files are deleted on purpose, at the times on our{" "}
              <Link className="link" href="/privacy">
                privacy page
              </Link>
              , and cannot be brought back. Always keep your own copy.
            </li>
          </ul>
        </section>

        <section>
          <h2>If you send files to a shop</h2>
          <ul>
            <li>Send only what you are allowed to send, and nothing unlawful or harmful.</li>
            <li>Send somebody else&apos;s papers only if they have agreed to it.</li>
          </ul>
        </section>

        <section>
          <h2>If you run a shop</h2>
          <ul>
            <li>Use a customer&apos;s files and details only for the job they asked for. If you saved a copy on your computer, delete it when the job is done.</li>
            <li>Keep your password to yourself. What is done with your login is your responsibility.</li>
            <li>Show the government fee and your own charge truthfully.</li>
            <li>Do not pretend to be another shop, a bank or a government office.</li>
          </ul>
        </section>

        <section>
          <h2>When something goes wrong</h2>
          <ul>
            <li>WeDesk is new. It can be slow, stop for a while or change. Do not rely on it alone when you have a deadline.</li>
            <li>We offer it as it is, without a guarantee. As far as the law allows, we are not responsible for a loss because a file came late, was lost or was printed wrongly.</li>
            <li>We may close a shop that breaks these rules or puts customers at risk.</li>
          </ul>
        </section>

        <section>
          <h2>Stopping, and changes</h2>
          <p className="mt-3">
            You can stop using WeDesk whenever you like. To have your shop and its details deleted, or to ask about these rules, reach us at <ContactLink />. If the rules change, so does the date below.
          </p>
          <p className="mt-6 text-sm text-soft">Last changed on 24 December 2026.</p>
        </section>
      </main>
    </div>
  );
}
