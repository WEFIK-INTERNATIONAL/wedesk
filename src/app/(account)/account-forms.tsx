"use client";

import { useActionState, useState } from "react";
import { Field, FormNote } from "@/components/form";
import Link from "@/components/link";
import { slugify } from "@/lib/slug";
import { forgotAction, loginAction, registerAction, resetAction } from "./actions";

export function LoginForm({ wasReset, printer }: { wasReset: boolean; printer?: string }) {
  const [state, action, busy] = useActionState(loginAction, null);
  return (
    <form action={action} className="space-y-5">
      <h1 className="text-2xl">Log in to your shop</h1>
      {printer && (
        <>
          <input type="hidden" name="printer" value={printer} />
          <p className="rounded-md bg-yellow-pale px-4 py-3 text-sm font-semibold">WeDesk Printer wants to print for your shop. Log in to answer it.</p>
        </>
      )}
      <FormNote error={state?.errors.form} ok={wasReset && !state ? "Your password is changed. Log in with the new one." : undefined} />
      <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={state?.values?.email} error={state?.errors.email} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required error={state?.errors.password} />
      <button className="btn btn-big w-full" disabled={busy}>
        {busy ? "Logging in…" : "Log in"}
      </button>
      <p className="-my-2.5 flex flex-wrap justify-between gap-x-3 text-sm">
        <Link className="link py-2.5" href="/forgot">
          Forgot your password?
        </Link>
        <Link className="link py-2.5" href="/register">
          Open a new shop
        </Link>
      </p>
    </form>
  );
}

export function RegisterForm({ base, name: typed }: { base: string; name: string }) {
  const [state, action, busy] = useActionState(registerAction, null);
  const [name, setName] = useState(typed);
  const [slug, setSlug] = useState<string | null>(null); // null while it still follows the name
  const [changing, setChanging] = useState(false);
  const link = slug ?? slugify(name);
  // A name in Hindi or Bengali gives no link, and one that is taken needs another.
  const byHand = changing || Boolean(state?.errors.slug) || (name.trim() !== "" && !link);
  const address = (
    <span className="font-semibold [overflow-wrap:anywhere] text-ink">
      {base}/s/{link || "your-shop"}
    </span>
  );
  return (
    <form action={action} className="space-y-5">
      <h1 className="text-2xl">Open your shop on WeDesk</h1>
      <FormNote error={state?.errors.form} />
      <Field label="Shop name" name="shopName" required maxLength={60} autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} error={state?.errors.shopName} />
      {byHand ? (
        <Field
          label="Your shop's link"
          name="slug"
          required
          maxLength={40}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={changing}
          value={link}
          onChange={(e) => {
            setChanging(true); // keeps the field while it is empty for a moment
            setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
          }}
          error={state?.errors.slug}
          hint={
            <>
              {address}
              <br />
              Your QR code will point here, so it cannot be changed later.
            </>
          }
        />
      ) : (
        <div className="flex items-start justify-between gap-3 rounded-md bg-counter py-2 pr-1 pl-3 text-sm">
          <input type="hidden" name="slug" value={link} />
          <p className="py-1">
            Your shop&apos;s link, for good: {address}
          </p>
          <button type="button" className="btn btn-quiet px-3 text-sm underline underline-offset-3" onClick={() => setChanging(true)}>
            Change
          </button>
        </div>
      )}
      <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={state?.values?.email} error={state?.errors.email} hint="For logging in. Customers do not see it." />
      <Field label="Password" name="password" type="password" autoComplete="new-password" required minLength={8} error={state?.errors.password} hint="At least 8 characters." />
      <button className="btn btn-big w-full" disabled={busy}>
        {busy ? "Opening your shop…" : "Open my shop"}
      </button>
      <p className="text-sm">
        By opening a shop you agree to our{" "}
        <Link className="link" href="/terms">
          terms
        </Link>
        , and to handle customers&apos; files as our{" "}
        <Link className="link" href="/privacy">
          privacy page
        </Link>{" "}
        promises them.
      </p>
      <p className="-my-2.5 text-sm">
        Already have a shop?{" "}
        <Link className="link inline-block py-2.5" href="/login">
          Log in
        </Link>
      </p>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, busy] = useActionState(forgotAction, null);
  return (
    <form action={action} className="space-y-5">
      <h1 className="text-2xl">Reset your password</h1>
      <FormNote error={state?.errors.form} ok={state?.done ? "If a shop uses that email, a link is on its way. It works for one hour." : undefined} />
      <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={state?.values?.email} error={state?.errors.email} />
      <button className="btn btn-big w-full" disabled={busy}>
        {busy ? "Sending…" : "Send me a link"}
      </button>
      <p className="-my-2.5 text-sm">
        <Link className="link inline-block py-2.5" href="/login">
          Back to log in
        </Link>
      </p>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action, busy] = useActionState(resetAction.bind(null, token), null);
  return (
    <form action={action} className="space-y-5">
      <h1 className="text-2xl">Choose a new password</h1>
      <FormNote error={state?.errors.form} />
      <Field label="New password" name="password" type="password" autoComplete="new-password" required minLength={8} error={state?.errors.password} hint="At least 8 characters. Every device will be logged out." />
      <button className="btn btn-big w-full" disabled={busy}>
        {busy ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}
