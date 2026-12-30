"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { setMessages } from "@/app/dashboard/actions";
import { canStayAwake } from "@/components/awake";
import { Icon } from "@/components/icon";

/** `key` belongs to us, `address` is what the server knows about this login. See lib/push.ts. */
export type Push = { key: string; address: string | null };
type State = "looking" | "off" | "busy" | "on" | "blocked" | "install" | "never";

/** Set while the owner wants messages on this device. It outlasts a logout and an address that stopped working. */
const WANTED = "wedesk:messages";
const isIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

/** Asks the browser for the address where it takes messages. Without a connection some browsers never answer. */
const subscribe = (key: string) =>
  Promise.race([ask(key), new Promise<never>((_, reject) => setTimeout(() => reject(new Error("no answer")), 30_000))]);

/** The same address comes back until the browser changes it. */
async function ask(key: string): Promise<string> {
  if (!(await navigator.serviceWorker.getRegistration("/"))) await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: key };
  try {
    return (await pushManager.subscribe(options)).endpoint;
  } catch (e) {
    const old = await pushManager.getSubscription(); // made with another key
    if (!old) throw e;
    await old.unsubscribe();
    return (await pushManager.subscribe(options)).endpoint;
  }
}

function useMessages({ key, address }: Push) {
  const [state, setState] = useState<State>("looking");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let here = true;
    async function look(): Promise<State> {
      // An iPhone offers this only to websites on its home screen.
      if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return isIphone() ? "install" : "never";
      if (Notification.permission === "denied") return "blocked";
      if (Notification.permission !== "granted" || !(address || localStorage.getItem(WANTED))) return "off";
      const now = await subscribe(key);
      if (now !== address) await setMessages(now);
      return "on";
    }
    look()
      .catch((): State => "off")
      .then((found) => here && setState(found));
    return () => {
      here = false;
    };
  }, [key, address]);

  /** Resolves to true when it is done. */
  const turn = useCallback(
    async (on: boolean) => {
      let end: State = on ? "off" : "on";
      setFailed(false);
      setState("busy");
      try {
        const answer = on ? await Notification.requestPermission() : "granted"; // first of all: only a fresh tap may ask
        if (answer === "granted") {
          await setMessages(on ? await subscribe(key) : null);
          if (on) localStorage.setItem(WANTED, "1");
          else localStorage.removeItem(WANTED);
          end = on ? "on" : "off";
        } else if (answer === "denied") end = "blocked";
      } catch {
        setFailed(true);
      }
      setState(end);
      return end === (on ? "on" : "off");
    },
    [key],
  );
  return { state, failed, turn };
}

const HOW_ON_IPHONE = "On an iPhone this works once WeDesk is on your home screen: tap Share, then Add to Home Screen. Open WeDesk from there and log in.";
export const ASKED = "wedesk:asked-messages";

/** Offered once on the job list of a phone: a phone in a pocket cannot show a list. */
export function MessagesCard({ push }: { push: Push }) {
  const { state, failed, turn } = useMessages(push);
  const [asked, setAsked] = useState(true);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- known only in the browser
  useEffect(() => setAsked(localStorage.getItem(ASKED) !== null), []);
  function done() {
    localStorage.setItem(ASKED, "1");
    setAsked(true);
  }
  if (asked || !(state === "off" || state === "busy" || state === "install")) return null;
  return (
    <section aria-label="Messages about new jobs" className="hidden animate-arrive rounded-lg bg-white p-4 pointer-coarse:block">
      <p className="flex gap-3">
        <Icon name="bell" className="mt-0.5 size-6" />
        <span>
          <strong className="block">Hear about every new job</strong>
          {state === "install" ? HOW_ON_IPHONE : "This phone gets a message for each new job, even when it is locked."}
        </span>
      </p>
      {failed && <p role="alert" className="mt-2 text-sm font-semibold text-alarm">That did not work. Check the internet connection and try again.</p>}
      <p className="mt-3 flex gap-2">
        {state !== "install" && (
          <button type="button" className="btn flex-1" disabled={state === "busy"} onClick={() => turn(true).then((worked) => worked && done())}>
            {state === "busy" ? "Switching on…" : "Switch on messages"}
          </button>
        )}
        <button type="button" className="btn btn-line" onClick={done}>
          {state === "install" ? "OK" : "Not now"}
        </button>
      </p>
    </section>
  );
}

const AWAKE = "wedesk:awake";
/** Whether this device should keep its screen on while the job list is open. */
export function useAwakeWish(): [boolean, (on: boolean) => void] {
  const [on, set] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- known only in the browser
  useEffect(() => set(localStorage.getItem(AWAKE) === "on"), []);
  return [
    on,
    (wish) => {
      localStorage.setItem(AWAKE, wish ? "on" : "off");
      set(wish);
    },
  ];
}

type InstallEvent = Event & { prompt: () => Promise<unknown> };
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const tellAll = () => listeners.forEach((f) => f());
if (typeof window !== "undefined") {
  // Chrome on Android hands us its own "install" question, to be asked when the owner wants it.
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as InstallEvent;
    tellAll();
  });
  addEventListener("appinstalled", () => {
    offer = null;
    tellAll();
  });
}
const subscribeOffer = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));

/** Everything that belongs to the device in the owner's hand and not to the shop. */
export function ThisPhone({ push }: { push: Push }) {
  const { state, failed, turn } = useMessages(push);
  const [awake, setAwake] = useAwakeWish();
  const install = useSyncExternalStore(subscribeOffer, () => offer, () => null);
  return (
    <section id="this-phone" className="-scroll-mt-20 rounded-lg bg-white p-5 lg:p-6">
      <h2 className="text-lg">This phone or computer</h2>
      <p className="text-sm text-soft">Only for the device you are using now.</p>
      <div className="mt-3 divide-y divide-line">
        <Wish on={state === "on"} disabled={!["off", "on"].includes(state)} onChange={turn} label="Message me about every new job">
          {state === "install"
            ? HOW_ON_IPHONE
            : state === "blocked"
              ? "Your browser blocks messages from WeDesk. Allow notifications for this site in the browser's settings, then come back."
              : state === "never"
                ? "This browser cannot receive messages. Chrome can."
                : "Also when the phone is locked. If messages come late, allow your browser to run in the background in the phone's battery settings."}
          {failed && <strong className="mt-1 block text-alarm">That did not work. Check the internet connection and try again.</strong>}
        </Wish>
        {state !== "looking" && canStayAwake() && (
          <Wish on={awake} onChange={setAwake} label="Keep the screen on">
            While the job list is open. Good for a phone that lies on the counter, plugged in.
          </Wish>
        )}
        {install && (
          <div className="flex flex-wrap items-center justify-between gap-3 py-4">
            <p className="min-w-0 flex-1 basis-52">
              <strong className="block font-semibold">WeDesk on your home screen</strong>
              <span className="text-sm text-soft">Opens your job list with one tap, like an app.</span>
            </p>
            <button type="button" className="btn btn-line" onClick={() => void install.prompt()}>
              <Icon name="plus" />
              Add
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function Wish({ on, disabled, onChange, label, children }: { on: boolean; disabled?: boolean; onChange: (on: boolean) => void; label: string; children: ReactNode }) {
  return (
    <label className="flex items-start justify-between gap-4 py-4">
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-soft">{children}</span>
      </span>
      <input type="checkbox" className="switch mt-0.5" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
