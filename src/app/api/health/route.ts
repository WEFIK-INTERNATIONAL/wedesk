import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** For an uptime monitor. Touches the database, which also keeps a free one from being paused. */
export async function GET() {
  try {
    await (await getDb()).execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("Health check failed:", e);
    return Response.json({ ok: false }, { status: 503 });
  }
}
