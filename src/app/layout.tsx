import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

// Anek by Ek Type, cut down to Latin and the rupee sign: 62 KB. Hindi and Bengali use the phone's own
// fonts, because the matching Anek files are several times larger and customers are on mobile data.
const anek = localFont({
  src: "../fonts/anek-latin.woff2",
  variable: "--font-anek",
  weight: "400 800",
  declarations: [{ prop: "font-stretch", value: "100% 125%" }],
});

export const metadata: Metadata = {
  metadataBase: URL.parse(process.env.APP_URL ?? "") ?? undefined,
  title: { default: "WeDesk: one QR code for your print shop's counter", template: "%s | WeDesk" },
  description: "Customers scan one QR code, send files and get a 4-digit number. Your shop sees every job in one list. No app and no phone number needed.",
  applicationName: "WeDesk",
};

// "cover" makes iPhones tell us where the notch and the home bar are, so that bars at the edge keep clear of them.
export const viewport: Viewport = { themeColor: "#ebeef1", viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={anek.variable}>
      <body>{children}</body>
    </html>
  );
}
