"use client";

import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: ReactNode };

/** A labelled input that announces its own error. A password can be looked at, because nobody types it well on a phone. */
export function Field({ label, error, hint, id, className = "", type, ...input }: FieldProps) {
  const name = id ?? input.name;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const secret = type === "password";

  // Hidden again on sending: a browser offers to remember a password only if it looks like one.
  useEffect(() => {
    const form = open && box.current?.form;
    if (!form) return;
    const hide = () => setOpen(false);
    form.addEventListener("submit", hide);
    return () => form.removeEventListener("submit", hide);
  }, [open]);

  return (
    <div className={className}>
      <label htmlFor={name} className="block text-sm font-semibold">
        {label}
      </label>
      <div className="relative mt-1">
        <input ref={box} id={name} type={secret && open ? "text" : type} className={`field ${secret ? "pr-18" : ""}`} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${name}-help` : undefined} {...(secret && { autoCapitalize: "none", autoCorrect: "off", spellCheck: false })} {...input} />
        {secret && (
          <button type="button" className="absolute inset-y-0 right-0 min-w-16 rounded-md px-3 text-sm font-semibold" aria-pressed={open} aria-label={`Show ${label.toLowerCase()}`} onClick={() => setOpen(!open)}>
            {open ? "Hide" : "Show"}
          </button>
        )}
      </div>
      {(error || hint) && (
        <p id={`${name}-help`} className={`mt-1 text-sm ${error ? "font-semibold text-alarm" : "text-soft"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

/** For anything about the form as a whole. Always in the page, so screen readers hear it change. */
export function FormNote({ error, ok }: { error?: string; ok?: string }) {
  return (
    <p role={error ? "alert" : "status"} className={`rounded-md px-4 py-3 text-sm font-semibold empty:hidden ${error ? "bg-pink-pale" : "bg-green-pale"}`}>
      {error ?? ok}
    </p>
  );
}
