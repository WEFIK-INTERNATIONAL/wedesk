import type { InputHTMLAttributes, ReactNode } from "react";

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: ReactNode };

/** A labelled input that announces its own error. */
export function Field({ label, error, hint, id, className = "", ...input }: FieldProps) {
  const name = id ?? input.name;
  return (
    <div className={className}>
      <label htmlFor={name} className="block text-sm font-semibold">
        {label}
      </label>
      <input id={name} className="field mt-1" aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${name}-help` : undefined} {...input} />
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
