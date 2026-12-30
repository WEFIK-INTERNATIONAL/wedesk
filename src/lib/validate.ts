import { z } from "zod";
import { cleanName } from "./files.ts";
import { MAX_COPIES, MAX_FILE_BYTES, MAX_FILES, MAX_NOTE } from "./limits.ts";
import { BOARDS, type Board } from "./look.ts";
import { parseMoney } from "./price.ts";
import { PRINT_NOTES, SYSTEMS } from "./printer.ts";

// Every value that comes from outside passes through here, for customers and shops alike.

const line = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);
const https = z.union([z.literal(""), z.url({ protocol: /^https$/, error: "Paste the full link, starting with https://" })]);

/** Indian numbers however they are typed, stored as +91 and ten digits. */
export function parsePhone(input: string): string | null {
  let digits = input.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  return digits.length === 10 ? `+91${digits}` : null;
}
const phone = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (!v) return "";
    const ok = parsePhone(v);
    if (!ok) ctx.addIssue({ code: "custom", message: "Enter a 10-digit phone number." });
    return ok ?? z.NEVER;
  });

const money = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (!v) return null;
    const paise = parseMoney(v);
    if (paise === null) ctx.addIssue({ code: "custom", message: "Enter an amount like 25 or 25.50." });
    return paise ?? z.NEVER;
  });

// ---------------------------------------------------------------- accounts

const email = z.string().trim().toLowerCase().max(200).pipe(z.email("Enter a valid email address."));
export const newPassword = z.string().min(8, "Use at least 8 characters.").max(200, "That password is too long.");

export const loginForm = z.object({ email, password: z.string().max(200) });
export const forgotForm = z.object({ email });
export const registerForm = z.object({
  shopName: line(60).min(2, "Enter your shop's name."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Use at least 3 characters.")
    .max(40, "Use 40 characters or fewer.")
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use only a to z, 0 to 9 and single dashes."),
  email,
  password: newPassword,
});

// ---------------------------------------------------------------- shop settings

export const LANGUAGES = ["en", "hi", "bn"] as const;
export const KEEP_WAITING = [12, 24, 48, 72] as const;
export const KEEP_DONE = [0, 1, 6, 24, 48] as const;
const oneOf = (allowed: readonly number[]) => z.coerce.number().refine((n) => allowed.includes(n));

export const shopForm = z.object({
  name: line(60).min(2, "Enter your shop's name."),
  about: line(160),
  address: line(200),
  mapUrl: https,
  phone,
  whatsapp: phone,
  language: z.enum(LANGUAGES),
});
export const boardForm = z.object({ board: z.enum(Object.keys(BOARDS) as [Board, ...Board[]]) });

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time.");
export const hoursForm = z
  .array(
    z
      .object({ open: time, close: time })
      .refine((h) => h.close > h.open, "Closing time must be after opening time.")
      .nullable(),
  )
  .length(7);

export const ratesForm = z
  .object({ bwSingle: money, bwDouble: money, colorSingle: money, colorDouble: money, colorOn: z.boolean(), duplexOn: z.boolean() })
  .transform((r) => ({
    colorOn: r.colorOn,
    duplexOn: r.duplexOn,
    rates: { bw: { single: r.bwSingle, double: r.bwDouble }, color: { single: r.colorSingle, double: r.colorDouble } },
  }));

export const keepForm = z.object({ keepWaitingHours: oneOf(KEEP_WAITING), keepDoneHours: oneOf(KEEP_DONE) });

export const serviceForm = z.object({
  name: line(80).min(2, "Give the service a name."),
  category: line(40),
  about: line(500),
  documents: z
    .string()
    .transform((v) => v.split("\n").map((d) => d.trim()).filter(Boolean))
    .pipe(z.array(z.string().max(100, "Keep each document under 100 characters.")).max(20, "List 20 documents at most.")),
  govtFee: money,
  shopFee: money,
  feeFrom: z.boolean(),
  duration: line(60),
  officialUrl: https,
});

export const billForm = z.object({ amount: money, shopNote: line(150) });

// ---------------------------------------------------------------- customers

export const id = z.uuid();
export const token = z.string().regex(/^[\w-]{20,64}$/);
export const code = z.string().regex(/^\d{4}$/);

export const uploadRequest = z.object({
  token: token.nullish(),
  files: z
    .array(
      z.object({
        name: z.string().min(1).max(400),
        type: z.enum(["pdf", "jpg", "png"]),
        size: z.int().positive().max(MAX_FILE_BYTES),
        pages: z.int().positive().max(9999).nullable(),
        locked: z.boolean(),
      }),
    )
    .min(1)
    .max(MAX_FILES),
});

export const printRequest = z.object({
  token,
  note: z.string().trim().max(MAX_NOTE),
  files: z
    .array(
      z.object({
        id,
        color: z.boolean(),
        duplex: z.boolean(),
        copies: z.int().min(1).max(MAX_COPIES),
        range: z.string().trim().max(100).nullable(),
      }),
    )
    .max(MAX_FILES),
});

export const serviceRequest = z.object({ name: line(60), phone, note: line(MAX_NOTE) });

// ---------------------------------------------------------------- the program on the shop's computer

const version = z.string().regex(/^\d{1,4}(\.\d{1,4}){2,3}$/);
// Windows needs a printer's name back exactly as it gave it, so it is checked and never tidied.
const printers = z.array(z.object({ name: z.string().max(260).regex(/^[^\u0000-\u001f]+$/), color: z.boolean(), duplex: z.boolean() })).max(50);

export const hello = z.object({ name: z.string().trim().min(1).max(80).transform(cleanName), system: z.enum(SYSTEMS).default("windows"), version, printers });
const work = z.union([id, z.literal("test")]);
export const ask = z.object({
  version,
  printers: printers.optional(),
  fresh: z.boolean().optional(),
  listening: z.boolean(),
  ready: z.boolean(),
  holding: z.array(work).max(500).optional(),
  reports: z
    .array(z.object({ file: work, state: z.enum(["printing", "done", "failed"]), note: z.enum(PRINT_NOTES).nullable(), pages: z.int().positive().max(99_999).optional() }))
    .max(100),
});
/** The code on the computer's screen, however somebody types it. */
export const computerCode = z
  .string()
  .transform((v) => v.toUpperCase().replace(/[^A-Z0-9]/g, ""))
  .pipe(z.string().regex(/^[A-HJKMNP-Z2-9]{8}$/));
