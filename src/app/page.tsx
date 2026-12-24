import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Demo } from "@/components/landing/demo";
import { FinalBoard, NameForm, PosterPreview, YourShopProvider } from "@/components/landing/your-shop";
import Link from "@/components/link";
import { Logo } from "@/components/logo";

export default function Home() {
  return (
    <YourShopProvider>
      <header className="px-4 py-4">
        <div className="mx-auto flex max-w-6xl items-center gap-2">
          <Link href="/" aria-label="WeDesk home" className="mr-auto">
            <Logo />
          </Link>
          <a href="#questions" className="btn btn-quiet hidden sm:inline-flex">
            Questions
          </a>
          <Link href="/login" className="btn btn-quiet">
            Log in
          </Link>
          <Link href="/register" className="btn hidden sm:inline-flex">
            Open your shop
          </Link>
        </div>
      </header>

      <main>
        <section className="bg-yellow px-4 pt-14 pb-44 sm:pt-20 sm:pb-52">
          <div className="mx-auto max-w-6xl">
            <h1 className="wide max-w-5xl text-[clamp(2.5rem,7.4vw,6.25rem)] leading-[0.98]">Stop printing from your personal WhatsApp</h1>
            <p className="mt-6 mb-8 max-w-2xl text-lg">
              Put one QR code on your counter. Customers send files from their own phone and get a number. You see every job in one list.
            </p>
            <NameForm id="shop-start" />
          </div>
        </section>

        <section aria-label="Try it" className="px-4">
          <div className="mx-auto -mt-32 max-w-6xl sm:-mt-36">
            <Demo />
          </div>
        </section>

        <Heard />

        <section className="overflow-hidden bg-white px-4 py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl items-center gap-14 md:grid-cols-2">
            <PosterPreview />
            <div>
              <h2 className="text-3xl">Print this once</h2>
              <p className="mt-5 text-lg">
                It comes out of your own printer, A4 for the wall or A5 for the counter, with your name in your colour and the steps in English, Hindi and Bengali.
              </p>
              <p className="mt-4">The code never changes. Edit your prices, your hours or your services, and the poster on the wall is still right.</p>
            </div>
          </div>
        </section>

        <ServicePage />
        <FileLife />
        <DayEnd />
        <Questions />
        <FinalBoard />
      </main>

      <footer className="bg-ink px-4 py-10 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-3 text-sm">
          <span className="mr-auto">
            <Logo />
          </span>
          <Link href="/privacy" className="underline-offset-4 hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="underline-offset-4 hover:underline">
            Terms
          </Link>
          <Link href="/login" className="underline-offset-4 hover:underline">
            Log in
          </Link>
          <a href="https://www.wefik.in" rel="noopener" className="underline-offset-4 hover:underline">
            Made by Wefik in Kolkata
          </a>
        </div>
      </footer>
    </YourShopProvider>
  );
}

/** The sentences every print shop hears all day, and where each one goes. */
function Heard() {
  const lines = [
    { said: "Bhaiya, WhatsApp number do", means: "Give me your WhatsApp number", now: "They scan the code. Your number stays yours." },
    { said: "Isme se do copy, wo wala colour", means: "Two copies of this one, that one in colour", now: "Copies, colour and sides are written on each file." },
    { said: "PAN card ke liye kya-kya lagega?", means: "What do I need for a PAN card?", now: "Your page lists the papers and your charge." },
    { said: "Mera ho gaya kya?", means: "Is mine done?", now: "Their own phone turns green." },
    { said: "Mera Aadhaar delete kar dena", means: "Please delete my Aadhaar", now: "It deletes itself, and they can check." },
  ];
  return (
    <section className="px-4 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl">
        <h2 className="max-w-2xl text-3xl">What you hear all day, and where it goes</h2>
        <dl className="mt-10 border-t-2 border-ink">
          {lines.map((l) => (
            <div key={l.said} className="grid gap-x-10 gap-y-2 border-b border-edge py-6 md:grid-cols-[1.25fr_1fr] md:items-center">
              <dt>
                <span lang="hi-Latn" className="block text-2xl leading-tight font-bold">
                  “{l.said}”
                </span>
                <span className="mt-1 block text-sm text-soft">{l.means}</span>
              </dt>
              <dd className="flex items-start gap-3 text-lg">
                <Icon name="check" className="mt-1 size-5 text-[#0b6b3a]" />
                {l.now}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function ServicePage() {
  return (
    <section className="px-4 py-20 sm:py-28">
      <div className="mx-auto grid max-w-6xl items-center gap-12 md:grid-cols-[1fr_1.1fr]">
        <div>
          <h2 className="text-3xl">Answer it once, on your page</h2>
          <p className="mt-5 text-lg">
            List your services with the papers to bring and what each one costs. The government fee and your charge are always two separate lines, so nobody argues about it at the counter.
          </p>
          <p className="mt-4">Start from ready-made entries for PAN, Aadhaar, passport, voter ID, PM-KISAN and more. Add your charge and they are live.</p>
        </div>
        <figure>
          <div className="rounded-lg bg-white p-6 shadow-[0_10px_40px_rgb(23_24_28/0.1)] sm:p-8">
            <h3 className="text-xl">PAN card, new</h3>
            <dl className="figures mt-4 divide-y divide-line">
              <Row name="Government fee">₹107</Row>
              <Row name="Shop charge">₹100</Row>
              <Row name="Total" strong>
                ₹207
              </Row>
            </dl>
            <h4 className="mt-6 font-bold">What to bring</h4>
            <ul className="mt-2 space-y-2">
              {["Aadhaar card", "Date of birth proof", "1 passport-size photo", "Phone with the number linked to Aadhaar"].map((d) => (
                <li key={d} className="flex items-center gap-3">
                  <span className="size-5 shrink-0 rounded-sm border-2 border-edge" aria-hidden="true" />
                  {d}
                </li>
              ))}
            </ul>
          </div>
          <figcaption className="mt-3 text-center text-sm text-soft">An example. You type your own charges.</figcaption>
        </figure>
      </div>
    </section>
  );
}

function Row({ name, strong = false, children }: { name: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={`flex justify-between py-2.5 ${strong ? "text-lg font-bold" : ""}`}>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** What happens to one Aadhaar copy, in order. */
function FileLife() {
  const steps = [
    { paper: "yellow", when: "10:02 am", title: "Sent", text: "It goes to private storage. It has no public link, and only your login can open it." },
    { paper: "blue", when: "10:09 am", title: "Printed", text: "You print it from the job. It never sits in your WhatsApp or your gallery." },
    { paper: "green", when: "10:15 am", title: "Collected", text: "The job closes. You choose how long files stay after that, from not at all to 48 hours." },
    { paper: "grey", when: "Next morning", title: "Gone", text: "The file is deleted from storage by itself. The customer can also delete it earlier from their phone." },
  ];
  return (
    <section className="bg-white px-4 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl">
        <h2 className="max-w-3xl text-3xl">Nobody&apos;s Aadhaar stays on your computer</h2>
        <ol className="mt-12 grid overflow-hidden rounded-lg md:grid-cols-4">
          {steps.map((s) => (
            <li key={s.title} className={`paper-${s.paper} flex flex-col bg-(--paper) p-6 md:min-h-72`}>
              <p className="figures text-sm font-semibold">{s.when}</p>
              <h3 className="wide mt-auto pt-10 text-2xl">{s.title}</h3>
              <p className="mt-2">{s.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 max-w-2xl text-sm text-soft">Files you save to your own computer are outside WeDesk. Print from the job instead, and there is nothing left to clean up.</p>
      </div>
    </section>
  );
}

function DayEnd() {
  const parts = [
    ["Cash", "₹820"],
    ["UPI", "₹450"],
    ["Other", "₹0"],
    ["Not paid", "₹25"],
  ] as const;
  return (
    <section className="px-4 py-20 sm:py-28">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 className="max-w-xl text-3xl">At closing time, the drawer should match</h2>
          <p className="max-w-md">Tap Cash or UPI when you hand over the prints. If somebody pays later, note the name and the job shows as not paid until they do.</p>
        </div>
        <figure className="mt-10">
          <div className="rounded-lg bg-white p-6 sm:p-10">
            <p className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
              <span className="digits text-[clamp(3.5rem,11vw,8rem)]">₹1,270</span>
              <span className="text-lg font-semibold">collected today, 41 jobs</span>
            </p>
            <dl className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {parts.map(([name, sum]) => (
                <div key={name} className={`rounded-md px-4 py-3 ${name === "Not paid" ? "bg-pink-pale" : "bg-counter"}`}>
                  <dt className="text-sm">{name}</dt>
                  <dd className="figures text-xl font-bold">{sum}</dd>
                </div>
              ))}
            </dl>
          </div>
          <figcaption className="mt-3 text-sm text-soft">Example numbers. This is how your History screen adds up a day.</figcaption>
        </figure>
      </div>
    </section>
  );
}

function Questions() {
  const list = [
    ["Do customers need an app or an account?", "No. The code opens a web page. They pick a file, choose copies and colour, and get a number. They do not type a name or a phone number to print."],
    ["What do I need?", "The computer or phone you already use, with internet and a browser such as Chrome. Your printer stays as it is."],
    ["Does it print by itself?", "No. You press Print and your computer's normal print window opens. Nothing reaches your printer without you."],
    ["Which files can they send?", "PDF, JPG and PNG, up to 10 MB each and five files at a time."],
    ["What about password-protected files like e-Aadhaar?", "WeDesk notices them. The customer is asked to tell you the password at the counter, and it is never stored."],
    [
      "What if the power goes?",
      "Turn off “Take new jobs” from any phone. Customers see that you are not taking files, and the jobs you already have are still there when the light comes back.",
    ],
    ["Does WeDesk take a cut of my payments?", "No. Customers pay you directly, in cash or by UPI, as they do now. WeDesk only keeps the count."],
  ] as const;
  return (
    <section id="questions" className="scroll-mt-6 bg-white px-4 py-20 sm:py-28">
      <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[1fr_1.6fr]">
        <h2 className="text-3xl">Questions shop owners ask</h2>
        <div className="border-t-2 border-ink">
          {list.map(([q, a]) => (
            <details key={q} className="group border-b border-edge">
              <summary className="flex min-h-16 items-center justify-between gap-4 py-4 text-lg font-semibold">
                {q}
                <Icon name="plus" className="size-6 transition-transform group-open:rotate-45" />
              </summary>
              <p className="max-w-prose pr-10 pb-6">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
