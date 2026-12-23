import type { Metadata } from "next";
import { Settings } from "@/components/dashboard/settings";
import { listDevices } from "@/lib/auth";
import { requireShop } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await requireShop();
  const devices = await listDevices(session.userId);
  const { name, slug, about, address, mapUrl, phone, whatsapp, language, board, logoVersion, hours, rates, colorOn, duplexOn, keepWaitingHours, keepDoneHours } = session.shop;
  return (
    <Settings
      email={session.email}
      // The session id itself stays on the server; the page only needs to tell the rows apart.
      devices={devices.map((d, i) => ({ id: i, device: d.device, seenAt: d.seenAt.toISOString(), here: d.id === session.id }))}
      shop={{ name, slug, about, address, mapUrl, phone, whatsapp, language, board, logoVersion, hours, rates, colorOn, duplexOn, keepWaitingHours, keepDoneHours }}
    />
  );
}
