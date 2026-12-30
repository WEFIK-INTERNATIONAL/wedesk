import type { NextConfig } from "next";
import { existsSync } from "node:fs";
import { networkInterfaces } from "node:os";

const dev = process.env.NODE_ENV === "development";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src 'self'${dev ? " ws:" : ""}`,
  "frame-src 'self' blob:", // the shop previews and prints files in a frame
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The site offers the Android app only when it is there. It needs a signature, and the key for that is not in this repository.
  env: { ANDROID_APP: existsSync("public/WeDesk-Printer.apk") ? "ready" : "" },
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  // The built-in database is for one machine only. Leave its 20 MB out of a real deployment.
  outputFileTracingExcludes: process.env.DATABASE_URL || process.env.VERCEL ? { "/*": ["node_modules/@electric-sql/**"] } : undefined,
  // Lets your phone open the dev server over Wi-Fi after scanning the QR code.
  allowedDevOrigins: dev
    ? Object.values(networkInterfaces())
        .flat()
        .filter((a) => a?.family === "IPv4" && !a.internal)
        .map((a) => a!.address)
    : undefined,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // A customer's private link is in the address bar. It must never travel to another site.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
        ],
      },
      // Not on /api: this policy would stop the browser's own PDF viewer from opening a file.
      { source: "/((?!api/).*)", headers: [{ key: "Content-Security-Policy", value: csp }] },
    ];
  },
};

export default config;
