const REQUIRED = [
  "APP_URL",
  "APP_SECRET",
  "CRON_SECRET",
  "DATABASE_URL",
  "S3_ENDPOINT",
  "S3_REGION",
  "S3_BUCKET",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
];

/** WEDESK_LOCAL=1 lets a production build run on one machine with the built-in database and disk. */
const live = () => process.env.NODE_ENV === "production" && process.env.WEDESK_LOCAL !== "1";

/** The first thing wrong with the settings, in words for whoever is entering them. null when they are complete. */
export function settingsProblem(): string | null {
  if (!live()) return null;
  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (missing.length) return `These settings are missing: ${missing.join(", ")}.`;
  const short = ["APP_SECRET", "CRON_SECRET"].filter((name) => process.env[name]!.length < 32);
  if (short.length) return `${short.join(" and ")} must have at least 32 characters.`;
  // It goes into every printed QR code, so a slip here is expensive.
  if (!/^https?:\/\/[^/\s]+\/?$/.test(process.env.APP_URL!)) return "APP_URL must be the whole address and nothing after it, like https://wedesk.wefik.in";
  return null;
}

/** Stands in front of the database: a half-configured server must not accept documents. */
export function checkEnv() {
  const problem = settingsProblem();
  if (problem) throw new Error(`WeDesk is not set up yet. ${problem} See SETUP.md.`);
}

export function appSecret(): string {
  const secret = process.env.APP_SECRET;
  if (secret) return secret;
  if (live()) throw new Error("APP_SECRET is missing. See SETUP.md.");
  return "local-development-only";
}

const megabytes = (name: string, fallback: number) => (Number(process.env[name]) || fallback) * 1024 * 1024;
/** Waiting files one shop may hold, so one flooded shop cannot fill the bucket for everyone. */
export const shopStorageLimit = () => megabytes("SHOP_STORAGE_MB", 200);
/** Waiting files across all shops. Keep it just under what the bucket allows. */
export const totalStorageLimit = () => megabytes("TOTAL_STORAGE_MB", 900);
