import type { CSSProperties, ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Demo } from "@/components/landing/demo";
import css from "@/components/landing/landing.module.css";
import { Roll, Seen } from "@/components/landing/motion";
import { FinalBoard, NameForm, PosterPreview, StartBar, YourShopProvider } from "@/components/landing/your-shop";
import Link from "@/components/link";
import { Logo, WefikMark } from "@/components/logo";

/** Its place in a row of things that move one after the other. */
const nth = (i: number) => ({ "--i": i }) as CSSProperties;

export default function Home() {
  return (
    <YourShopProvider>
      <header className="px-4 py-4">
        <div className="mx-auto flex max-w-6xl items-center gap-2">
          <Link href="/" aria-label="WeDesk by Wefik, home" className="mr-auto flex">
            <Logo>
              {" "}
              <span className="text-sm leading-none text-soft">by Wefik</span>
            </Logo>
          </Link>
          <a href="#demo" className="btn btn-quiet hidden md:inline-flex">
            How it works
          </a>
          <a href="#questions" className="btn btn-quiet hidden sm:inline-flex">
            Questions
          </a>
          <Link href="/login" className="btn btn-quiet shrink-0 whitespace-nowrap">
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
            <h1 className="wide text-[clamp(2.2rem,9.4vw,7rem)] leading-[0.98]">
              <span className={`block w-fit ${css.scan}`}>
                <span>Customers scan.</span>
              </span>{" "}
              <span className={`block w-fit ${css.print}`}>
                <span>You print.</span>
              </span>
            </h1>
            <p className="mt-6 mb-8 max-w-3xl text-lg">
              For print shops, cyber cafes and online centres. Put one QR code on your counter. Customers send files from their phone, and you see every job in one list.
            </p>
            <NameForm id="shop-start" label="Type your shop's name and see it below" />
          </div>
        </section>

        <section aria-label="How it works" className="px-4">
          <div className="mx-auto -mt-32 max-w-6xl sm:-mt-36">
            <Demo />
          </div>
        </section>

        <FewerQuestions />

        <section className="overflow-hidden bg-white px-4 py-20 sm:py-28">
          <div className="mx-auto grid max-w-6xl items-center gap-14 md:grid-cols-2">
            <PosterPreview />
            <div>
              <h2 className="text-3xl">Print your poster once</h2>
              <p className="mt-5 text-lg">
                It comes out of your own printer, A4 for the wall or A5 for the counter. It has your shop&apos;s name, your colour, and the steps in English, Hindi and Bengali.
              </p>
              <p className="mt-4">The code never changes. Change your prices, hours or services at any time, and the same poster still works.</p>
            </div>
          </div>
        </section>

        <ServicePage />
        <FileLife />
        <DayEnd />
        <Questions />
        <FinalBoard />
      </main>
      <StartBar />

      <footer className="bg-ink px-4 py-10 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 text-sm">
          <span className="mr-auto flex">
            <Logo />
          </span>
          <Link href="/privacy" className="py-2.5 underline-offset-4 hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="py-2.5 underline-offset-4 hover:underline">
            Terms
          </Link>
          <Link href="/login" className="py-2.5 underline-offset-4 hover:underline">
            Log in
          </Link>
          <a href="https://www.wefik.in" rel="noopener" className="group inline-flex items-center gap-2 py-2.5">
            <span className="text-white/75">A product by</span>
            <span className="inline-flex items-center gap-1.5 font-semibold underline-offset-4 group-hover:underline">
              <WefikMark className="h-3 transition-transform duration-200 group-hover:-translate-y-0.5" />
              Wefik
            </span>
          </a>
        </div>
      </footer>
    </YourShopProvider>
  );
}

/** What customers ask at every print shop, and what answers it now. */
function FewerQuestions() {
  const lines = [
    ["What is your WhatsApp number?", "They scan the code. Your number stays private."],
    ["Two copies of this, and that one in colour.", "Copies, colour and sides are written on each file."],
    ["What do I need for a PAN card?", "Your page shows the papers and the price."],
    ["Is mine done?", "Their phone turns green when it is ready."],
    ["Please delete my Aadhaar.", "It deletes itself, and they can check."],
  ] as const;
  return (
    <section className="px-4 py-20 sm:py-28">
      <Seen className="mx-auto max-w-6xl">
        <h2 className="max-w-2xl text-3xl">Fewer questions at your counter</h2>
        <dl className="mt-10 border-t-2 border-ink">
          {lines.map(([asked, answer], i) => (
            <div key={asked} className="grid gap-x-10 gap-y-2 border-b border-edge py-6 md:grid-cols-[1.25fr_1fr] md:items-center">
              <dt className="text-xl font-bold md:text-2xl">“{asked}”</dt>
              <dd className="flex items-start gap-3 text-lg" style={nth(i)}>
                <Icon name="check" className={`mt-0.5 size-6 text-[#0b6b3a] ${css.tick}`} />
                {answer}
              </dd>
            </div>
          ))}
        </dl>
      </Seen>
    </section>
  );
}

function ServicePage() {
  return (
    <section className="px-4 py-20 sm:py-28">
      <div className="mx-auto grid max-w-6xl items-center gap-12 md:grid-cols-[1fr_1.1fr]">
        <div>
          <h2 className="text-3xl">Show the papers and the price</h2>
          <p className="mt-5 text-lg">
            Your page lists each service with the papers to bring and what it costs. If there is a government fee, it has its own line above your charge.
          </p>
          <p className="mt-4">
            Start from ready-made services for PAN, Aadhaar, passport, voter ID, <span className="whitespace-nowrap">PM-KISAN</span> and more. Add your charge and they are live.
          </p>
        </div>
        <figure>
          <Seen className="rounded-lg bg-white p-6 shadow-[0_10px_40px_rgb(23_24_28/0.1)] sm:p-8">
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
              {["Aadhaar card", "Date of birth proof", "1 passport-size photo", "Phone with the number linked to Aadhaar"].map((d, i) => (
                <li key={d} className="flex items-center gap-3" style={nth(i)}>
                  <span className="grid size-6 shrink-0 place-content-center rounded-sm border-2 border-edge">
                    <Icon name="check" className={`size-5 ${css.tick}`} />
                  </span>
                  {d}
                </li>
              ))}
            </ul>
          </Seen>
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
    { paper: "yellow", icon: "lock", when: "10:02 am", title: "Sent", text: "It goes to private storage. Only your login can open it." },
    { paper: "blue", icon: "print", when: "10:09 am", title: "Printed", text: "You print it from the job. It is never in your WhatsApp or your gallery." },
    { paper: "green", icon: "check", when: "10:15 am", title: "Collected", text: "The job closes. You choose how long files stay after that: up to 48 hours, or not at all." },
    { paper: "grey", icon: "trash", when: "Next morning", title: "Deleted", text: "The file deletes itself. The customer can also delete it earlier from their phone." },
  ] as const;
  return (
    <section className="bg-white px-4 py-20 sm:py-28">
      <Seen className="mx-auto max-w-6xl">
        <h2 className="max-w-3xl text-3xl">Customer files delete themselves</h2>
        <ol className="mt-12 grid overflow-hidden rounded-lg md:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title} className={`paper-${s.paper} relative isolate flex flex-col bg-(--paper) p-6 md:min-h-72 ${css.sweep}`} style={nth(i)}>
              <Icon name={s.icon} className="absolute top-5 right-5 size-8" />
              <p className="figures text-sm font-semibold">{s.when}</p>
              <h3 className="wide pt-10 text-2xl md:pt-24 md:text-xl lg:text-2xl">{s.title}</h3>
              <p className="mt-2">{s.text}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10 max-w-2xl">
          <h3 className="text-xl font-bold">Print the whole job with one press</h3>
          <p className="mt-2">With the free program for Windows, one press on the job sends every file to the right printer with the customer&apos;s copies, colour and sides — from a computer or a phone. Without it, the normal print window opens on a computer and the share menu on a phone, as before.</p>
        </div>
        <p className="mt-6 max-w-2xl text-sm text-soft">WeDesk cannot delete a file that you save on your own phone or computer. It is safer to print straight from the job.</p>
      </Seen>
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
          <h2 className="max-w-xl text-3xl">See the day&apos;s total at closing time</h2>
          <p className="max-w-md">Tap Cash or UPI when you hand over the prints. If somebody pays later, the job stays marked as not paid.</p>
        </div>
        <figure className="mt-10">
          <Seen className="rounded-lg bg-white p-6 sm:p-10">
            <p className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
              <span className="digits text-[clamp(3.5rem,11vw,8rem)]">
                <Roll value="₹1,270" />
              </span>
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
          </Seen>
          <figcaption className="mt-3 text-sm text-soft">Example numbers. Your History screen shows this for every day.</figcaption>
        </figure>
      </div>
    </section>
  );
}

function Questions() {
  const list = [
    ["Do customers need an app or an account?", "No. The code opens a web page. They pick a file, choose copies and colour, and get a number. They do not type a name or a phone number to print."],
    ["Can I run my shop from a phone?", "Yes. The job list, printing, prices and the day's total all work on a phone. If you like, your phone tells you about every new job, even when it is locked."],
    ["What do I need?", "The phone or computer you already use, with internet and a browser such as Chrome. Your printer stays as it is. The free program for Windows lets you print with one press; without it you print through the normal window."],
    ["Does it print by itself?", "With the free program for Windows, one press prints the whole job on your own printer with the customer's choices for copies, colour and sides — from a computer or a phone. The computer running the program must be on Windows 10 or 11 and must be switched on. Printing without any press can also be switched on. Without the program, the normal print window opens on a computer and the share menu on a phone."],
    ["Which files can they send?", "PDF, JPG and PNG, up to 10 MB each and five files at a time."],
    ["What about files with a password, like e-\u2060Aadhaar?", "WeDesk marks the file as locked and asks the customer to tell you the password at the counter. The password is never stored."],
    [
      "What if the power goes?",
      "Turn off “Take new jobs” from any phone. Customers see that you are not taking files, and the jobs you already have are still there when the light comes back.",
    ],
    ["Does WeDesk take any money from my payments?", "No. Customers pay you directly, in cash or by UPI, as they do now. WeDesk only adds up the total."],
  ] as const;
  return (
    <section id="questions" className="-scroll-mt-20 bg-white px-4 py-20 sm:py-28">
      <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[1fr_1.6fr]">
        <h2 className="text-3xl">Questions shop owners ask</h2>
        <div className={`border-t-2 border-ink ${css.answers}`}>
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
