"use client";

import { useEffect, useRef, type ComponentProps, type CSSProperties } from "react";
import css from "./landing.module.css";

/**
 * Plays the small animation of whatever is inside when the visitor gets there, once. The page arrives finished, so
 * nothing is missing without JavaScript: only a block that is still below the screen goes back to its first frame.
 */
export function Seen({ className = "", ...rest }: ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current!;
    if (box.getBoundingClientRect().top < innerHeight) return;
    box.dataset.motion = "wait";
    const watch = new IntersectionObserver(
      (seen) => {
        const { intersectionRatio, intersectionRect } = seen.at(-1)!;
        // Much of the block is showing, or much of a small screen is filled by it.
        if (intersectionRatio < 0.4 && intersectionRect.height < innerHeight * 0.4) return;
        box.dataset.motion = "play";
        watch.disconnect();
      },
      { threshold: [0.1, 0.2, 0.3, 0.4] },
    );
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  return <div ref={ref} className={`${css.seen} ${className}`} {...rest} />;
}

/** A number whose digits roll into place, like the display over a counter. The stylesheet draws it, so it is read aloud, found and copied once, as plain text. */
export function Roll({ value }: { value: string }) {
  return (
    <>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className={css.roll}>
        {[...value].map((c, i) =>
          /\d/.test(c) ? <i key={i} style={{ "--d": c, "--i": value.slice(0, i).replace(/\D/g, "").length } as CSSProperties} /> : <b key={i} data-sign={c} />,
        )}
      </span>
    </>
  );
}
