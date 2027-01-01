import type { CSSProperties, ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Demo } from "@/components/landing/demo";
import css from "@/components/landing/landing.module.css";
import { Roll, Seen } from "@/components/landing/motion";
import { FinalBoard, NameForm, PosterPreview, StartBar, YourShopProvider } from "@/components/landing/your-shop";
import Link from "@/components/link";
import { Logo, WefikMark } from "@/components/logo";
import { APP } from "@/lib/printer";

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
          <a href="#questions" className="btn btn-quiet hidden md:inline-flex">
            Questions
          </a>
          {/* No room next to "Log in" on the smallest phones. It is in the footer too. */}
          <Link href="/help" className="btn btn-quiet hidden shrink-0 max-sm:px-2.5 min-[22.5rem]:inline-flex">
            Help
          </Link>
          <Link href="/login" className="btn btn-quiet shrink-0 whitespace-nowrap max-sm:px-2.5">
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

        <OnePress />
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
          <Link href="/help" className="py-2.5 underline-offset-4 hover:underline">
            Help
          </Link>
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

/** One press, and each file comes out of the right printer. */
function OnePress() {
  const ways = [
    ["computer", "With a computer", "Install our free program on the Windows computer. It uses every printer that Windows knows."],
    ...(APP.ready ? [["mobile", "With only a phone", "Install our free Android app. It prints straight to a printer in the same Wi-\u2060Fi."] as const] : []),
  ] as const;
  return (
    <section className="overflow-hidden bg-ink px-4 py-20 text-white sm:py-28">
      <div className="mx-auto grid max-w-6xl items-center gap-14 md:grid-cols-[1.15fr_1fr] md:gap-20">
        <div>
          <h2 className="text-3xl">One press prints the whole job</h2>
          <p className="mt-5 text-lg">Every file goes to the right printer, with the copies, the colour and the sides that the customer chose. Press Print on any device, even when you are not at the counter.</p>
          <dl className="mt-8 border-t-2 border-white">
            {ways.map(([icon, name, text]) => (
              <div key={name} className="grid grid-cols-[1.75rem_1fr] gap-x-4 border-b border-white/25 py-5">
                <dt className="contents text-lg font-bold">
                  <Icon name={icon} className="mt-0.5 size-7" />
                  <span>{name}</span>
                </dt>
                <dd className="col-start-2 mt-1">{text}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6 text-sm text-white/75">Without {APP.ready ? "them" : "the program"} it works as before: the print window opens on a computer, and the share menu on a phone.</p>
        </div>
        <Seen
          role="img"
          aria-label="Job 4821 has two files. After one press on Print, two copies of the admit card come out of the black and white printer, and the photo comes out of the colour printer."
          className="mx-auto w-full max-w-md"
        >
          <div className="paper-yellow relative isolate flex items-center gap-4 rounded-lg bg-(--paper) px-4 py-4 text-ink sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="digits text-3xl">4821</p>
              <p className="mt-1.5 text-sm leading-snug">Admit card, 2 copies</p>
              <p className="text-sm leading-snug">Photo, colour</p>
            </div>
            <span className={`btn min-h-12 shrink-0 ${css.tapped}`}>
              <Icon name="print" />
              Print
            </span>
          </div>
          <div className="mt-8 grid grid-cols-2 gap-6 sm:gap-10">
            {[2, 1].map((copies, printer) => (
              <div key={printer} className="text-center">
                <p className="text-sm font-semibold">{printer ? "Colour" : "Black and white"}</p>
                <span className="relative z-10 mt-2.5 block h-4 rounded-sm bg-grey" />
                <div className={`${css.slot} relative mx-auto h-52 w-[72%] sm:h-60`}>
                  {Array.from({ length: copies }, (_, i) => (
                    <Sheet key={i} colour={printer === 1} className={css.out} style={{ ...nth(printer * 2 + i), marginTop: `${(copies - 1 - i) * 1.4}rem`, marginLeft: `${(copies - 1 - i) * 0.6}rem` }} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Seen>
      </div>
    </section>
  );
}

function Sheet({ colour, className, style }: { colour: boolean; className?: string; style: CSSProperties }) {
  return (
    <svg viewBox="0 0 210 270" className={`absolute inset-x-0 top-0 w-full drop-shadow-[0_6px_14px_rgb(0_0_0/0.45)] ${className}`} style={style}>
      <path d="M0 0h210v270H0z" fill="#fff" />
      {colour ? (
        <>
          <path d="M20 24h170v222H20z" fill="var(--color-blue)" />
          <circle cx="140" cy="84" r="24" fill="var(--color-yellow)" />
          <path d="M20 190l52-58 44 46 30-30 44 48v50H20z" fill="var(--color-green)" />
        </>
      ) : (
        <>
          <path d="M22 26h92v14H22zM146 26h42v52h-42z" />
          <path d="M22 60h104M22 78h84M22 108h166M22 126h166M22 144h132M22 174h166M22 192h166M22 210h92" fill="none" stroke="#17181c" strokeWidth="5" />
        </>
      )}
    </svg>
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
    ["What do I need?", "The phone or computer you already use, with internet and a browser such as Chrome. Your printer stays as it is. To print a whole job with one press, install our free program on a Windows computer" + (APP.ready ? " or our free app on an Android phone." : ".")],
    ["Does it print by itself?", "Only if you want it to. Normally you press Print once for each job. You can also let small jobs print as soon as they arrive. The computer or phone that prints has to be switched on."],
    ["Which printers work?", "With the program for Windows 10 and 11, every printer that Windows knows, with a cable or in the network. " + (APP.ready ? "With the Android app, printers in the same Wi-\u2060Fi that understand AirPrint or Mopria. Most Wi-\u2060Fi printers of the last ten years do. For any other printer the phone's share menu is still there." : "From a phone alone, every printer in your phone's share menu.")],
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
        <div>
          <h2 className="text-3xl">Questions shop owners ask</h2>
          <p className="mt-4">
            Every button and every problem is explained in the{" "}
            <Link href="/help" className="link">
              help
            </Link>
            .
          </p>
        </div>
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
