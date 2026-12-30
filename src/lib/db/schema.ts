import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Hours } from "../hours.ts";
import type { FileType } from "../limits.ts";
import { NO_RATES, type Rates } from "../price.ts";
import { PRINT_STATES, SYSTEMS, type Printer, type PrintNote, type PrintState } from "../printer.ts";
import { STATUSES } from "../status.ts";

// Row level security is switched on for every table and no policy is ever added. Hosts such as
// Supabase can publish tables over HTTP; this makes them unreadable that way. The app connects
// as the table owner, which is not affected.

const at = () => timestamp({ withTimezone: true });
const createdAt = () => at().notNull().defaultNow();
const bytea = customType<{ data: Uint8Array }>({ dataType: () => "bytea" });

export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(), // always stored lower case
  passwordHash: text().notNull(),
  createdAt: createdAt(),
}).enableRLS();

export const sessions = pgTable(
  "sessions",
  {
    id: text().primaryKey(), // SHA-256 of the cookie value, so a leaked table logs nobody in
    userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
    device: text().notNull().default(""),
    createdAt: createdAt(),
    seenAt: createdAt(),
    expiresAt: at().notNull(),
  },
  (t) => [index().on(t.userId)],
).enableRLS();

/** Where to reach a device that asked for messages about new jobs. One for each login, and gone with it. */
export const pushes = pgTable("pushes", {
  sessionId: text().primaryKey().references(() => sessions.id, { onDelete: "cascade" }),
  address: text().notNull().unique(),
  createdAt: createdAt(),
}).enableRLS();

export const passwordResets = pgTable("password_resets", {
  id: text().primaryKey(), // SHA-256 of the token in the link
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: at().notNull(),
}).enableRLS();

export const shops = pgTable("shops", {
  id: uuid().primaryKey().defaultRandom(),
  ownerId: uuid().notNull().unique().references(() => users.id),
  slug: text().notNull().unique(), // printed on the QR poster, so it never changes
  name: text().notNull(),
  about: text().notNull().default(""),
  address: text().notNull().default(""),
  mapUrl: text().notNull().default(""),
  phone: text().notNull().default(""),
  whatsapp: text().notNull().default(""),
  hours: jsonb().$type<Hours>().notNull().default([]),
  board: text().notNull().default("blue"), // signboard colour, see lib/look.ts
  language: text().notNull().default("en"),
  logoVersion: integer(), // null when there is no logo
  rates: jsonb().$type<Rates>().notNull().default(NO_RATES),
  paused: boolean().notNull().default(false),
  colorOn: boolean().notNull().default(true),
  duplexOn: boolean().notNull().default(true),
  keepWaitingHours: integer().notNull().default(24),
  keepDoneHours: integer().notNull().default(24),
  createdAt: createdAt(),
}).enableRLS();

// Apart from `shops` so that reading a shop never drags its image along.
export const logos = pgTable("logos", {
  shopId: uuid().primaryKey().references(() => shops.id, { onDelete: "cascade" }),
  type: text().notNull(),
  bytes: bytea().notNull(),
}).enableRLS();

/**
 * The computer a shop's printers are connected to, or a phone in the same Wi-Fi as the printer. It runs a program from
 * printer/ and asks for work with its own key.
 * One for each shop. Until the owner accepts it, `shopId` is empty and it can do nothing.
 */
export const computers = pgTable("computers", {
  id: uuid().primaryKey().defaultRandom(),
  shopId: uuid().unique().references(() => shops.id, { onDelete: "cascade" }),
  key: text().notNull().unique(), // SHA-256 of its key, so a leaked table prints nothing
  code: text().unique(), // on its screen, for the owner to compare. Gone once it is accepted
  name: text().notNull(),
  system: text({ enum: SYSTEMS }).notNull().default("windows"),
  version: text().notNull(),
  printers: jsonb().$type<Printer[]>().notNull().default([]),
  bw: text(), // names of the chosen printers
  color: text(),
  auto: boolean().notNull().default(false),
  slip: boolean().notNull().default(false),
  test: jsonb().$type<TestPage>(),
  createdAt: createdAt(),
  seenAt: createdAt(),
}).enableRLS();
export type TestPage = { which: "bw" | "color"; state: PrintState; note: PrintNote | null; at: string };

export const services = pgTable(
  "services",
  {
    id: uuid().primaryKey().defaultRandom(),
    shopId: uuid().notNull().references(() => shops.id, { onDelete: "cascade" }),
    name: text().notNull(),
    category: text().notNull().default(""),
    about: text().notNull().default(""),
    documents: jsonb().$type<string[]>().notNull().default([]),
    // Never merged into one figure: customers must see which part is the government's.
    govtFee: integer(),
    shopFee: integer(),
    feeFrom: boolean().notNull().default(false), // "from ₹30"
    duration: text().notNull().default(""),
    officialUrl: text().notNull().default(""),
    active: boolean().notNull().default(true),
    position: integer().notNull().default(0),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.shopId, t.position), check("services_fees", sql`${t.govtFee} >= 0 and ${t.shopFee} >= 0`)],
).enableRLS();

export const jobs = pgTable(
  "jobs",
  {
    id: uuid().primaryKey().defaultRandom(),
    // No cascade: a shop cannot be removed while jobs exist, or their files would be orphaned.
    shopId: uuid().notNull().references(() => shops.id),
    kind: text({ enum: ["print", "service"] }).notNull(),
    status: text({ enum: STATUSES }).notNull().default("draft"),
    code: text(), // the four digits
    codeActive: boolean().notNull().default(false),
    token: text().notNull().unique(), // the customer's private link
    serviceId: uuid().references(() => services.id, { onDelete: "set null" }),
    serviceName: text(), // as it was when asked for
    customerName: text().notNull().default(""),
    customerPhone: text().notNull().default(""),
    note: text().notNull().default(""),
    shopNote: text().notNull().default(""),
    estimate: integer(),
    amount: integer(),
    paidBy: text({ enum: ["cash", "upi", "other"] }),
    paidAt: at(),
    createdAt: createdAt(),
    submittedAt: at(),
    changedAt: createdAt(),
    closedAt: at(),
    expiresAt: at().notNull(),
    purgedAt: at(), // files are gone and the number is free again
  },
  (t) => [
    unique().on(t.shopId, t.id),
    // The database, not the code, guarantees that a live number is unique within a shop.
    uniqueIndex("jobs_live_code").on(t.shopId, t.code).where(sql`code_active`),
    index().on(t.shopId, t.status),
    index().on(t.shopId, t.closedAt),
    index("jobs_due").on(t.expiresAt).where(sql`purged_at is null`),
    check("jobs_code", sql`${t.status} = 'draft' or ${t.code} ~ '^[0-9]{4}$'`),
    check("jobs_amount", sql`${t.amount} >= 0`),
  ],
).enableRLS();

export const files = pgTable(
  "files",
  {
    id: uuid().primaryKey().defaultRandom(),
    shopId: uuid().notNull(),
    jobId: uuid().notNull(),
    position: integer().notNull().default(0),
    name: text().notNull(),
    type: text().$type<FileType>().notNull(),
    size: integer().notNull(),
    parts: integer().notNull().default(0), // how many have arrived, in order
    pages: integer(), // counted on the customer's phone, so only ever an estimate
    locked: boolean().notNull().default(false),
    color: boolean().notNull().default(false),
    duplex: boolean().notNull().default(false),
    copies: integer().notNull().default(1),
    range: text(),
    printState: text({ enum: PRINT_STATES }), // null until it was first sent to the shop's computer
    printNote: text().$type<PrintNote>(),
    printAt: at(), // the press of the button. The same moment for all files of one press
    createdAt: createdAt(),
    removeAt: at(), // asked to go: unreadable from now on
    deletedAt: at(), // really gone from storage
    deleteAttempts: integer().notNull().default(0),
    deleteError: text(),
    retryAt: at(),
  },
  (t) => [
    // Both columns, so a file can never point at another shop's job.
    foreignKey({ columns: [t.shopId, t.jobId], foreignColumns: [jobs.shopId, jobs.id] }).onDelete("cascade"),
    index().on(t.jobId),
    index("files_live").on(t.shopId).where(sql`deleted_at is null`),
    index("files_print").on(t.shopId).where(sql`print_state in ('waiting', 'printing', 'stopping')`),
    check("files_size", sql`${t.size} > 0`),
    check("files_copies", sql`${t.copies} between 1 and 20`),
  ],
).enableRLS();

export const events = pgTable(
  "events",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    jobId: uuid().notNull().references(() => jobs.id, { onDelete: "cascade" }),
    type: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.jobId)],
).enableRLS();

export const limits = pgTable("limits", {
  key: text().primaryKey(),
  count: integer().notNull(),
  resetAt: at().notNull(),
}).enableRLS();

export type Shop = typeof shops.$inferSelect;
export type Service = typeof services.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type FileRow = typeof files.$inferSelect;
export type Computer = typeof computers.$inferSelect;
