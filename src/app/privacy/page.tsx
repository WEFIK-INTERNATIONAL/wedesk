import type { Metadata } from "next";
import { ContactLink } from "@/components/contact-link";
import Link from "@/components/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Privacy", description: "What WeDesk does with customers' files and shop owners' details, and when they are deleted." };

// Every sentence here describes what the code does. If you change the behaviour, change this page.
export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <header>
        <Link href="/" aria-label="WeDesk home">
          <Logo />
        </Link>
      </header>
      <main className="mt-12 space-y-10 pb-16 [&_h2]:text-xl [&_li]:mt-2 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        <div>
          <h1 className="text-3xl">What happens to your files and details</h1>
          <p className="mt-4 text-lg">WeDesk carries files from a customer&apos;s phone to one shop&apos;s counter. It keeps as little as it can, for as short as it can.</p>
        </div>

        <section>
          <h2>If you send files to a shop</h2>
          <ul>
            <li>Only the shop you send to can open your files. Other customers and other shops cannot. There is no public link to them.</li>
            <li>To print, we do not ask for your name, phone number or an account.</li>
            <li>If you upload files but never send them, they are deleted within about two hours.</li>
            <li>If you send files and do not come, they are deleted after 12 to 72 hours, counted from when the shop next opens. The shop chooses how long. Its page tells you.</li>
            <li>After the job is finished they are deleted at once or within 48 hours. Again the shop chooses, and its page tells you.</li>
            <li>You can delete your files yourself at any time from the page with your number.</li>
            <li>From the moment a file expires nobody can open it. It is removed from storage soon after, normally within the hour.</li>
            <li>The number, file names, print settings, your note and the price stay for 30 days so the shop can keep its accounts. Then they are deleted.</li>
            <li>If a PDF needs a password, tell the shop at the counter. WeDesk never asks for it.</li>
            <li>If the shop uses the printing program, your file is also sent to the program on the shop&apos;s own computer at the moment it is printed. The program keeps it in memory only and does not save it to disk. Windows keeps its own copy in the print queue until the printer has finished.</li>
          </ul>
        </section>

        <section>
          <h2>If you ask a shop for a service</h2>
          <p className="mt-3">Your name, phone number and message are optional. Only that shop sees them, and they are deleted at the latest 30 days after the shop last worked on your request.</p>
        </section>

        <section>
          <h2>What the shop can do</h2>
          <p className="mt-3">
            The shop can view, print and save your files while they exist. WeDesk cannot delete a copy that the shop has printed, or saved on its own phone, computer or printer. The shop is responsible for those, as it always has been. If you give a copy of your Aadhaar, you can use a masked Aadhaar, which hides the first eight digits.
          </p>
        </section>

        <section>
          <h2>If you run a shop</h2>
          <ul>
            <li>We store your email, a scrambled form of your password that cannot be turned back, and the shop details you type in.</li>
            <li>Your shop page is public. Your phone number appears on it only if you add it.</li>
            <li>We remember which devices are logged in, by browser name, so that you can log them out.</li>
            <li>
              If you switch on messages about new jobs, we store the address your browser gives us for that device, until you switch them off or log out. Google, Apple, Mozilla or Microsoft deliver the messages. We send them empty, so none of these companies learns anything about a job.
            </li>
            <li>If you connect the printing program, we store the computer&apos;s name, the names of its printers and when it last asked for work, until you disconnect it. When a job is ready to print, an empty message is sent over Supabase to wake the program; it says nothing about the job or its files.</li>
          </ul>
        </section>

        <section>
          <h2>Cookies and tracking</h2>
          <p className="mt-3">
            There is no advertising, no analytics and no tracking. One cookie keeps shop owners logged in and one remembers the language a customer chose. A customer&apos;s phone also remembers its own recent job numbers. To stop abuse we count requests per connection, using a code that does not reveal the internet address.
          </p>
        </section>

        <section>
          <h2>Ask us</h2>
          <p className="mt-3">
            To see, correct or delete what we hold about you, ask the shop first, because it holds the job.
            You can also reach us at <ContactLink />.
          </p>
          <p className="mt-6 text-sm text-soft">Last changed on 30 December 2026.</p>
        </section>
      </main>
    </div>
  );
}
