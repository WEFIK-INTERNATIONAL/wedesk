import { useEffect } from "react";

export const canStayAwake = () => "wakeLock" in navigator;

/** Keeps the phone's screen on while `on` is true and the page is in front. A locked phone stops uploads and lists. */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !canStayAwake()) return;
    let lock: WakeLockSentinel | undefined;
    let here = true;
    // The phone takes it back whenever the page goes out of sight, and may refuse when the battery is low.
    const hold = () => {
      if (document.hidden) return;
      navigator.wakeLock.request("screen").then(
        (given) => (here ? (lock = given) : void given.release()),
        () => {},
      );
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      here = false;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, [on]);
}
