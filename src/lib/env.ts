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

/** Called once when the server starts. A half-configured server must not accept documents. */
export function checkEnv() {
  if (!live()) return;
  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`WeDesk cannot start. Missing: ${missing.join(", ")}. See SETUP.md.`);
  for (const name of ["APP_SECRET", "CRON_SECRET"]) {
    if (process.env[name]!.length < 32) throw new Error(`${name} must be at least 32 characters. See SETUP.md.`);
  }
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
