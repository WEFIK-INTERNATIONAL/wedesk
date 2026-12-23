import { timingSafeEqual } from "node:crypto";
import { cleanup } from "@/lib/cleanup";

export const maxDuration = 60;

/** Called on a schedule (see SETUP.md) with "Authorization: Bearer CRON_SECRET". */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const result = await cleanup();
    // A failing scheduler run is how you find out that files are not being deleted.
    return Response.json(result, { status: result.failed ? 500 : 200 });
  } catch (e) {
    console.error("Cleanup failed:", e);
    return Response.json({ error: "server" }, { status: 500 });
  }
}

export const POST = GET;
