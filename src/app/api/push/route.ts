import { respond } from "@/lib/http";
import { news } from "@/lib/push";
import { currentSession } from "@/lib/session";

/** What a phone should say after it was woken by an empty message. Asked by public/sw.js. */
export function GET() {
  return respond(async () => {
    const session = await currentSession();
    if (!session) return Response.json({ error: "signed_out" }, { status: 401 });
    return Response.json(await news(session), { headers: { "cache-control": "no-store" } });
  });
}
