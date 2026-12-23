// npm run reset-link -- owner@example.com: prints a one-hour password reset link to pass on yourself.
// For helping a shop owner while email is not set up.
import { startReset } from "../src/lib/auth.ts";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: npm run reset-link -- owner@example.com");
  process.exit(1);
}
if (!process.env.DATABASE_URL || !process.env.APP_URL) {
  console.error("Set DATABASE_URL and APP_URL in .env.local first.\nOn your own machine, use Forgot password on the site: the link appears in the terminal.");
  process.exit(1);
}

const token = await startReset(email);
console.log(token ? `${process.env.APP_URL.replace(/\/+$/, "")}/reset/${token}` : "No shop uses that email address.");
process.exit(token ? 0 : 1);
